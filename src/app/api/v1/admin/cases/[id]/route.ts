import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { requireStaff } from "@/lib/auth";
import { getPaymentGateway } from "@/lib/gateway";
import { writeAuditLog } from "@/lib/audit";
import { getClientIp, okJson, withApiHandler } from "@/lib/http";

const patchCaseSchema = z.object({
  status: z.enum(["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"]).optional(),
  deduct_deposit_idr: z.number().int().nonnegative().optional(),
  note: z.string().trim().max(2000).optional(),
});

export const PATCH = withApiHandler(
  async (req: NextRequest, ctx: { params: Promise<{ id: string }> }, requestId) => {
    const staff = await requireStaff(req, ["ADMIN_OPS"], requestId);
    const { id: caseId } = await ctx.params;
    const body = patchCaseSchema.parse(await req.json());
    const gw = getPaymentGateway();

    const updated = await withTransaction(async (client) => {
      const cRes = await client.query<{
        id: string;
        booking_id: string;
        kind: string;
        status: string;
        amount_idr: string | null;
        booking_deposit_idr: string;
      }>(
        `SELECT cs.id, cs.booking_id, cs.kind, cs.status, cs.amount_idr, b.deposit_idr AS booking_deposit_idr
           FROM cases cs
           JOIN bookings b ON b.id = cs.booking_id
          WHERE cs.id = $1::uuid
          FOR UPDATE OF cs`,
        [caseId]
      );
      const item = cRes.rows[0];
      if (!item) {
        throw new ApiError({ status: 404, code: "NOT_FOUND", message: "Kasus tidak ditemukan." });
      }

      if (typeof body.deduct_deposit_idr === "number") {
        const depRes = await client.query<{ id: string; amount_idr: string; status: string }>(
          `SELECT id, amount_idr, status FROM deposits WHERE booking_id = $1 FOR UPDATE`,
          [item.booking_id]
        );
        const dep = depRes.rows[0];
        const depAmount = dep ? Number(dep.amount_idr) : Number(item.booking_deposit_idr);

        if (body.deduct_deposit_idr > depAmount) {
          throw new ApiError({
            status: 422,
            code: "VALIDATION_FAILED",
            message: `Potongan (${body.deduct_deposit_idr}) tidak boleh melebihi nilai deposit (${depAmount}).`,
          });
        }
        // AC-5.3.b: Deduction > 50% requires SUPER_ADMIN
        if (body.deduct_deposit_idr > depAmount * 0.5 && staff.role !== "SUPER_ADMIN") {
          throw new ApiError({
            status: 403,
            code: "FORBIDDEN",
            message: "Potongan lebih dari 50% deposit memerlukan persetujuan SUPER_ADMIN.",
          });
        }

        const remainder = depAmount - body.deduct_deposit_idr;
        const depStatus =
          body.deduct_deposit_idr === 0
            ? "RETURNED"
            : remainder === 0
              ? "FORFEITED"
              : "PARTIALLY_RETURNED";

        if (dep) {
          await client.query(
            `UPDATE deposits SET deducted_idr = $2, status = $3, decided_by = $4 WHERE id = $1`,
            [dep.id, body.deduct_deposit_idr, depStatus, staff.id]
          );
        }

        if (remainder > 0) {
          const payRes = await client.query<{ id: string; gateway_invoice_id: string }>(
            `SELECT id, gateway_invoice_id FROM payments
              WHERE booking_id = $1 AND purpose = 'BOOKING' AND status = 'PAID' LIMIT 1`,
            [item.booking_id]
          );
          if (payRes.rows[0]) {
            const idemKey = crypto.randomUUID();
            const ref = await gw.requestRefund({
              gatewayInvoiceId: payRes.rows[0].gateway_invoice_id,
              amountIdr: remainder,
              idempotencyKey: idemKey,
              reason: `Pengembalian sisa deposit kasus ${item.kind}`,
            });
            await client.query(
              `INSERT INTO refunds (booking_id, payment_id, kind, amount_idr, status, gateway_refund_id, idempotency_key, completed_at)
               VALUES ($1, $2, 'DEPOSIT_RETURN', $3, $4, $5, $6, CASE WHEN $4 = 'SUCCEEDED' THEN now() ELSE NULL END)`,
              [item.booking_id, payRes.rows[0].id, remainder, ref.status, ref.gatewayRefundId, idemKey]
            );
          }
        }
      }

      const nextStatus = body.status ?? item.status;
      await client.query(
        `UPDATE cases
            SET status = $2,
                amount_idr = COALESCE($3, amount_idr),
                note = COALESCE($4, note),
                closed_at = CASE WHEN $2 IN ('RESOLVED', 'CLOSED') THEN now() ELSE closed_at END
          WHERE id = $1`,
        [item.id, nextStatus, body.deduct_deposit_idr ?? null, body.note ?? null]
      );

      await writeAuditLog(
        {
          actorType: "STAFF",
          actorId: staff.id,
          action: "CASE_UPDATED",
          entityType: "case",
          entityId: item.id,
          beforeState: { status: item.status, amount_idr: item.amount_idr },
          afterState: { status: nextStatus, deduct_deposit_idr: body.deduct_deposit_idr ?? null },
          ip: getClientIp(req),
          requestId,
        },
        client
      );

      return { id: item.id, status: nextStatus };
    });

    return okJson(updated, requestId);
  }
);
