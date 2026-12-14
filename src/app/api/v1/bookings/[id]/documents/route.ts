import { NextRequest } from "next/server";
import { withTransaction } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { requireCustomer } from "@/lib/auth";
import { encryptAesGcm, maskNik } from "@/lib/crypto";
import { savePrivateImage } from "@/lib/storage";
import { writeAuditLog } from "@/lib/audit";
import { loadSystemPolicy } from "@/lib/policy";
import { checkRateLimit, getClientIp, okJson, withApiHandler } from "@/lib/http";

export const POST = withApiHandler(
  async (req: NextRequest, ctx: { params: Promise<{ id: string }> }, requestId) => {
    const customer = await requireCustomer(req, { requireVerifiedEmail: true });

    const limited = checkRateLimit({ key: `doc:${customer.id}`, limit: 10, windowMs: 3_600_000 });
    if (limited) {
      throw new ApiError({ status: 429, code: "RATE_LIMITED", message: "Batas unggah dokumen terlampaui." });
    }

    const { id: bookingId } = await ctx.params;
    const form = await req.formData();
    const docType = String(form.get("doc_type") ?? "").toUpperCase();
    const file = form.get("file");
    const nik = form.get("nik") ? String(form.get("nik")).trim() : null;
    const simClass = form.get("sim_class") ? String(form.get("sim_class")).toUpperCase() : null;
    const simExpiry = form.get("sim_expiry") ? String(form.get("sim_expiry")).trim() : null;

    if (docType !== "KTP" && docType !== "SIM" && docType !== "BUKTI_TRANSFER") {
      throw new ApiError({
        status: 400,
        code: "VALIDATION_FAILED",
        message: "doc_type harus KTP, SIM, atau BUKTI_TRANSFER.",
        details: [{ field: "doc_type", issue: "INVALID" }],
      });
    }

    if (!(file instanceof File)) {
      throw new ApiError({
        status: 400,
        code: "UPLOAD_INCOMPLETE",
        message: "Berkas gambar wajib dilampirkan.",
      });
    }

    if (docType === "KTP" && (!nik || !/^\d{16}$/.test(nik))) {
      throw new ApiError({
        status: 422,
        code: "VALIDATION_FAILED",
        message: "NIK wajib 16 digit numerik.",
        details: [{ field: "nik", issue: "MUST_BE_16_DIGITS" }],
      });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const saved = await savePrivateImage({ folder: "identity", buffer, encrypt: true });
    const policy = await loadSystemPolicy();

    const doc = await withTransaction(async (client) => {
      const bRes = await client.query<{
        id: string;
        status: string;
        scheme: string;
        end_date: string;
        vehicle_type: "MOTOR" | "MPV";
      }>(
        `SELECT b.id, b.status, b.scheme, b.end_date::text, v.type AS vehicle_type
           FROM bookings b
           JOIN vehicles v ON v.id = b.vehicle_id
          WHERE b.id = $1::uuid AND b.customer_id = $2
          FOR UPDATE OF b`,
        [bookingId, customer.id]
      );

      const booking = bRes.rows[0];
      if (!booking) {
        throw new ApiError({ status: 404, code: "NOT_FOUND", message: "Pesanan tidak ditemukan." });
      }
      if (booking.status !== "DRAFT" && booking.status !== "DOKUMEN_DITOLAK") {
        throw new ApiError({
          status: 409,
          code: "INVALID_STATE",
          message: `Dokumen tidak dapat diunggah pada status ${booking.status}.`,
        });
      }

      // Check consent exists before upload (AC-11.1.a)
      const consentRes = await client.query(
        `SELECT 1 FROM consents
          WHERE booking_id = $1 AND purpose = 'IDENTITY_VERIFICATION' AND granted = true`,
        [booking.id]
      );
      if (!consentRes.rowCount) {
        throw new ApiError({
          status: 422,
          code: "VALIDATION_FAILED",
          message: "Persetujuan data pribadi wajib diberikan sebelum unggah dokumen.",
        });
      }

      if (docType === "SIM") {
        const expectedClass = booking.vehicle_type === "MOTOR" ? "C" : "A";
        if (simClass !== expectedClass) {
          throw new ApiError({
            status: 422,
            code: "VALIDATION_FAILED",
            message: `Jenis kendaraan ${booking.vehicle_type} memerlukan SIM ${expectedClass}.`,
            details: [{ field: "sim_class", issue: "WRONG_SIM_CLASS" }],
          });
        }
        if (!simExpiry || simExpiry <= booking.end_date) {
          throw new ApiError({
            status: 422,
            code: "VALIDATION_FAILED",
            message: "Masa berlaku SIM harus melampaui tanggal kembali.",
            details: [{ field: "sim_expiry", issue: "EXPIRED_SIM" }],
          });
        }
      }

      const prevRes = await client.query<{ max_attempt: number | null }>(
        `SELECT MAX(attempt_no) AS max_attempt
           FROM identity_documents
          WHERE booking_id = $1 AND doc_type = $2`,
        [booking.id, docType]
      );
      const nextAttempt = (prevRes.rows[0]?.max_attempt ?? 0) + 1;
      if (nextAttempt > 3) {
        throw new ApiError({
          status: 422,
          code: "FILE_REJECTED",
          message: "Batas unggah ulang (3 kali) telah tercapai. Hubungi admin WhatsApp.",
        });
      }

      const ins = await client.query<{
        id: string;
        doc_type: string;
        attempt_no: number;
        status: string;
        nik_last4: string | null;
      }>(
        `INSERT INTO identity_documents (
           booking_id, doc_type, attempt_no, storage_key, sha256, mime_type, size_bytes,
           nik_enc, nik_last4, sim_class, sim_expiry, status
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::date, 'UPLOADED')
         RETURNING id, doc_type, attempt_no, status, nik_last4`,
        [
          booking.id,
          docType,
          nextAttempt,
          saved.storageKey,
          saved.sha256,
          saved.mimeType,
          saved.sizeBytes,
          nik ? encryptAesGcm(nik) : null,
          nik ? nik.slice(-4) : null,
          simClass,
          simExpiry,
        ]
      );

      // PRD 4.4: Re-uploading while DOKUMEN_DITOLAK moves booking back to MENUNGGU_VERIFIKASI & extends HOLD 12h
      if (booking.status === "DOKUMEN_DITOLAK") {
        await client.query(
          `UPDATE bookings
              SET status = 'MENUNGGU_VERIFIKASI', status_reason = NULL, version = version + 1, updated_at = now()
            WHERE id = $1`,
          [booking.id]
        );
        await client.query(
          `UPDATE availability_blocks
              SET expires_at = now() + ($2 || ' hours')::interval
            WHERE booking_id = $1 AND kind = 'HOLD' AND released_at IS NULL`,
          [booking.id, policy.holdVerificationHours]
        );
      }

      await writeAuditLog(
        {
          actorType: "CUSTOMER",
          actorId: customer.id,
          action: "IDENTITY_DOC_UPLOADED",
          entityType: "identity_document",
          entityId: ins.rows[0]!.id,
          afterState: { doc_type: docType, attempt_no: nextAttempt, booking_id: booking.id },
          ip: getClientIp(req),
          requestId,
        },
        client
      );

      return ins.rows[0]!;
    });

    return okJson(
      {
        id: doc.id,
        doc_type: doc.doc_type,
        attempt_no: doc.attempt_no,
        status: doc.status,
        nik_masked: doc.nik_last4 ? maskNik(doc.nik_last4) : null,
      },
      requestId,
      201
    );
  }
);
