import { query, withTransaction } from "@/lib/db";
import { logAlert } from "@/lib/errors";
import { deletePrivateFile } from "@/lib/storage";
import { processPaymentWebhookEvent } from "@/services/payment-processor";

const HOT_TABLES = [
  "bookings",
  "identity_documents",
  "availability_blocks",
  "payments",
  "notification_outbox",
  "idempotency_keys",
  "audit_logs",
  "private_files",
] as const;

export async function runOneMinuteJobs(): Promise<{ expiredHolds: number; processedWebhooks: number }> {
  let expiredHolds = 0;

  await withTransaction(async (client) => {
    const expired = await client.query<{ id: string; booking_id: string | null }>(
      `UPDATE availability_blocks
          SET released_at = now()
        WHERE kind = 'HOLD' AND released_at IS NULL AND expires_at < now()
        RETURNING id, booking_id`
    );
    expiredHolds = expired.rowCount ?? 0;

    for (const row of expired.rows) {
      if (!row.booking_id) continue;
      await client.query(
        `UPDATE bookings
            SET status = 'KEDALUWARSA',
                status_reason = CASE
                  WHEN status = 'MENUNGGU_VERIFIKASI' THEN 'VERIFICATION_TIMEOUT'
                  ELSE 'PAYMENT_EXPIRED'
                END,
                version = version + 1,
                updated_at = now()
          WHERE id = $1 AND status IN ('MENUNGGU_VERIFIKASI','MENUNGGU_PEMBAYARAN')`,
        [row.booking_id]
      );
      await client.query(
        `UPDATE payments SET status = 'EXPIRED'
          WHERE booking_id = $1 AND status = 'PENDING' AND expires_at < now()`,
        [row.booking_id]
      );
    }
  });

  const webhooks = await query<{ id: string }>(
    `SELECT id FROM webhook_events WHERE status = 'RECEIVED' ORDER BY received_at ASC LIMIT 20`
  );
  for (const w of webhooks.rows) {
    await processPaymentWebhookEvent(w.id).catch((err) => {
      process.stderr.write(JSON.stringify({ level: "error", job: "webhook", id: w.id, err: String(err) }) + "\n");
    });
  }

  return { expiredHolds, processedWebhooks: webhooks.rows.length };
}

export async function runFiveMinuteJobs(): Promise<{ lateCasesOpened: number }> {
  const wibHour = (new Date().getUTCHours() + 7) % 24;
  if (wibHour >= 7 && wibHour < 21) {
    const overdueVerif = await query<{ id: string; code: string }>(
      `SELECT id, code FROM bookings
        WHERE status = 'MENUNGGU_VERIFIKASI'
          AND updated_at < now() - interval '120 minutes'`
    );
    for (const b of overdueVerif.rows) {
      logAlert("ALR-09", "Antrean verifikasi melewati SLA 120 menit", { booking_id: b.id, code: b.code });
    }
  }

  const overdueWa = await query<{ id: string; booking_id: string | null }>(
    `SELECT id, booking_id FROM notification_outbox
      WHERE channel = 'WHATSAPP' AND status = 'MANUAL_TASK'
        AND created_at < now() - interval '15 minutes'`
  );
  if (overdueWa.rows.length > 0) {
    logAlert("ALR-10", "Tugas WhatsApp manual menumpuk > 15 menit", { count: overdueWa.rows.length });
  }

  const lateBookings = await query<{ id: string; code: string }>(
    `SELECT b.id, b.code FROM bookings b
      WHERE b.status = 'BERJALAN'
        AND b.end_at < now() - interval '60 minutes'
        AND NOT EXISTS (
          SELECT 1 FROM cases cs WHERE cs.booking_id = b.id AND cs.kind = 'LATE_RETURN'
        )`
  );
  for (const b of lateBookings.rows) {
    await query(
      `INSERT INTO cases (booking_id, kind, severity, status, note)
       VALUES ($1, 'LATE_RETURN', 'HIGH', 'OPEN', 'Melewati toleransi pengembalian 60 menit')`,
      [b.id]
    );
  }

  const overlaps = await query<{ vehicle_id: string }>(
    `SELECT a.vehicle_id
       FROM availability_blocks a
       JOIN availability_blocks b
         ON a.vehicle_id = b.vehicle_id AND a.id < b.id
        AND a.released_at IS NULL AND b.released_at IS NULL
        AND a.period && b.period
      LIMIT 5`
  );
  if (overlaps.rows.length > 0) {
    logAlert("ALR-07", "Terdeteksi blok ketersediaan tumpang tindih", { vehicles: overlaps.rows });
  }

  return { lateCasesOpened: lateBookings.rows.length };
}

export async function runDailyRetentionPurge(): Promise<{
  purgedDocs: number;
  expiredDrafts: number;
  prunedIdempotency: number;
  prunedNotifications: number;
  prunedWebhooks: number;
  vacuumedTables: number;
}> {
  const stats = {
    purgedDocs: 0,
    expiredDrafts: 0,
    prunedIdempotency: 0,
    prunedNotifications: 0,
    prunedWebhooks: 0,
    vacuumedTables: 0,
  };

  try {
    const dueDocs = await query<{ id: string; storage_key: string | null }>(
      `SELECT d.id, d.storage_key
         FROM identity_documents d
        WHERE d.purged_at IS NULL
          AND d.purge_after IS NOT NULL
          AND d.purge_after <= CURRENT_DATE
          AND NOT EXISTS (
            SELECT 1 FROM cases cs
             WHERE cs.booking_id = d.booking_id AND cs.status IN ('OPEN','IN_PROGRESS')
          )`
    );
    for (const doc of dueDocs.rows) {
      if (doc.storage_key) {
        await deletePrivateFile(doc.storage_key);
      }
      await query(
        `UPDATE identity_documents
            SET storage_key = NULL, nik_enc = NULL, status = 'PURGED', purged_at = now()
          WHERE id = $1`,
        [doc.id]
      );
      stats.purgedDocs++;
    }

    const drafts = await query(
      `UPDATE bookings SET status = 'KEDALUWARSA', status_reason = 'DRAFT_TTL', version = version + 1, updated_at = now()
        WHERE status = 'DRAFT' AND created_at < now() - interval '24 hours'`
    );
    stats.expiredDrafts = drafts.rowCount ?? 0;

    const idem = await query(`DELETE FROM idempotency_keys WHERE expires_at < now()`);
    stats.prunedIdempotency = idem.rowCount ?? 0;

    const notif = await query(
      `DELETE FROM notification_outbox
        WHERE status IN ('SENT','DONE') AND created_at < now() - interval '30 days'`
    );
    stats.prunedNotifications = notif.rowCount ?? 0;

    const wh = await query(
      `DELETE FROM webhook_events
        WHERE status IN ('PROCESSED','IGNORED_DUPLICATE') AND received_at < now() - interval '90 days'`
    );
    stats.prunedWebhooks = wh.rowCount ?? 0;

    for (const tbl of HOT_TABLES) {
      await query(`VACUUM ANALYZE ${tbl}`);
      stats.vacuumedTables++;
    }
  } catch (err) {
    logAlert("ALR-13", "Job retensi penghapusan dokumen gagal", { err: String(err) });
  }

  return stats;
}
