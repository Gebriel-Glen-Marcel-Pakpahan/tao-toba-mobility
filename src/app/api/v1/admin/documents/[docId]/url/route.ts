import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { requireStaff } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { createSignedFileUrl, readPrivateImage, verifySignedFileToken } from "@/lib/storage";
import { maskNik } from "@/lib/crypto";
import { getClientIp, okJson, withApiHandler } from "@/lib/http";

export const GET = withApiHandler(
  async (req: NextRequest, ctx: { params: Promise<{ docId: string }> }, requestId) => {
    const { docId } = await ctx.params;
    const downloadToken = req.nextUrl.searchParams.get("download_token");

    // Step 2: Signed 5-minute image stream
    if (downloadToken) {
      const claims = verifySignedFileToken(downloadToken);
      if (!claims || claims.docId !== docId) {
        throw new ApiError({ status: 401, code: "UNAUTHORIZED", message: "Tautan dokumen tidak valid atau kedaluwarsa." });
      }
      const img = await readPrivateImage(claims.storageKey);
      return new NextResponse(new Uint8Array(img.buffer), {
        status: 200,
        headers: {
          "Content-Type": img.mimeType,
          "Cache-Control": "private, no-store",
          "X-Request-Id": requestId,
        },
      });
    }

    // Step 1: RBAC ADMIN_OPS only (AC-11.2.a & AC-11.2.b: FINANCE & FIELD_STAFF get 403)
    const staff = await requireStaff(req, ["ADMIN_OPS"], requestId);

    const res = await query<{
      id: string;
      storage_key: string | null;
      nik_last4: string | null;
      status: string;
    }>(
      `SELECT id, storage_key, nik_last4, status FROM identity_documents WHERE id = $1::uuid`,
      [docId]
    );
    const doc = res.rows[0];
    if (!doc || !doc.storage_key || doc.status === "PURGED") {
      throw new ApiError({ status: 404, code: "NOT_FOUND", message: "Dokumen tidak ditemukan atau sudah dihapus." });
    }

    const signedUrl = createSignedFileUrl(doc.storage_key, doc.id, staff.id);

    await writeAuditLog({
      actorType: "STAFF",
      actorId: staff.id,
      action: "IDENTITY_DOC_VIEWED",
      entityType: "identity_document",
      entityId: doc.id,
      ip: getClientIp(req),
      requestId,
    });

    return okJson(
      {
        url: signedUrl,
        expires_in_sec: 300,
        nik_masked: doc.nik_last4 ? maskNik(doc.nik_last4) : null,
      },
      requestId
    );
  }
);
