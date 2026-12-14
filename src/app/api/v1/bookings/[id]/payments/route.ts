import { NextRequest } from "next/server";
import { withTransaction } from "@/lib/db";
import { ApiError, logAlert } from "@/lib/errors";
import { requireCustomer } from "@/lib/auth";
import { getPaymentGateway } from "@/lib/gateway";
import { loadSystemPolicy } from "@/lib/policy";
import { formatWibIso, withApiHandler, withIdempotency } from "@/lib/http";

export const POST = withApiHandler(
  async (req: NextRequest, ctx: { params: Promise<{ id: string }> }, requestId) => {
    const customer = await requireCustomer(req);
    const { id: bookingId } = await ctx.params;
    const rawBody = await req.text();
    const policy = await loadSystemPolicy();
    const gw = getPaymentGateway();

    return withIdempotency({
      req,
      scopeId: customer.id,
      rawBody,
      requestId,
      run: async () => {
        const invoice = await withTransaction(async (client) => {
          const bRes = await client.query<{
            id: string;
            code: string;
            status: string;
            total_idr: string;
            deposit_idr: string;
            email: string;
          }>(
            `SELECT b.id, b.code, b.status, b.total_idr, b.deposit_idr, c.email
               FROM bookings b
               JOIN customers c ON c.id = b.customer_id
              WHERE b.id = $1::uuid AND b.customer_id = $2
              FOR UPDATE OF b`,
            [bookingId, customer.id]
          );
          const booking = bRes.rows[0];
          if (!booking) {
            throw new ApiError({ status: 404, code: "NOT_FOUND", message: "Pesanan tidak ditemukan." });
          }
          if (booking.status !== "MENUNGGU_PEMBAYARAN") {
            throw new ApiError({
              status: 409,
              code: "INVALID_STATE",
              message: "Tagihan hanya dapat dibuat saat status MENUNGGU_PEMBAYARAN.",
            });
          }

          const existing = await client.query<{ cnt: string }>(
            `SELECT COUNT(*)::text AS cnt FROM payments WHERE booking_id = $1 AND purpose = 'BOOKING'`,
            [booking.id]
          );
          const attempt = Number(existing.rows[0]?.cnt ?? 0) + 1;
          if (attempt > 3) {
            throw new ApiError({
              status: 422,
              code: "PAYMENT_LIMIT_REACHED",
              message: "Batas pembuatan tagihan (3 kali) telah tercapai.",
            });
          }

          // Expire any previous pending invoice
          await client.query(
            `UPDATE payments SET status = 'EXPIRED' WHERE booking_id = $1 AND purpose = 'BOOKING' AND status = 'PENDING'`,
            [booking.id]
          );

          const rentalIdr = Number(booking.total_idr);
          const depositIdr = Number(booking.deposit_idr);
          const amountIdr = rentalIdr + depositIdr;
          const externalId = `${booking.code}-P${attempt}`;
          const expiresAt = new Date(Date.now() + policy.paymentTtlMinutes * 60_000);

          let gwRes;
          try {
            gwRes = await gw.createInvoice({
              externalId,
              amountIdr,
              description: `Sewa & deposit ${booking.code}`,
              expiresAt,
              customerEmail: booking.email,
            });
          } catch (err) {
            logAlert("ALR-06", "Gagal membuat tagihan ke payment gateway", {
              booking_id: booking.id,
              err: String(err),
            });
            throw new ApiError({
              status: 502,
              code: "GATEWAY_UNAVAILABLE",
              message: "Payment gateway sedang tidak tersedia. Silakan buat ulang tagihan.",
            });
          }

          const ins = await client.query<{ id: string }>(
            `INSERT INTO payments (
               booking_id, purpose, rental_idr, deposit_idr, amount_idr,
               gateway_invoice_id, external_id, status, expires_at
             ) VALUES ($1, 'BOOKING', $2, $3, $4, $5, $6, 'PENDING', $7::timestamptz)
             RETURNING id`,
            [
              booking.id,
              rentalIdr,
              depositIdr,
              amountIdr,
              gwRes.gatewayInvoiceId,
              externalId,
              expiresAt.toISOString(),
            ]
          );

          await client.query(
            `UPDATE availability_blocks
                SET expires_at = $2::timestamptz
              WHERE booking_id = $1 AND kind = 'HOLD' AND released_at IS NULL`,
            [booking.id, expiresAt.toISOString()]
          );

          return {
            payment_id: ins.rows[0]!.id,
            external_id: externalId,
            rental_idr: rentalIdr,
            deposit_idr: depositIdr,
            amount_idr: amountIdr,
            expires_at: formatWibIso(expiresAt),
            payment_url: gwRes.paymentUrl,
          };
        });

        return { status: 201, body: invoice };
      },
    });
  }
);
