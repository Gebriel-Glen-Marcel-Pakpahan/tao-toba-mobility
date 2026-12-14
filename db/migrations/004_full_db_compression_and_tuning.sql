-- Compress EVERY remaining varlena column (citext, text[], char(n), daterange, inet, numeric) with LZ4,
-- tune aggressive autovacuum on hot OLTP tables to prevent dead-tuple bloat,
-- and add covering, BRIN, and missing FK indexes for sub-millisecond queries at low storage cost.

DO $$
DECLARE
  col record;
  tbl record;
  use_lz4 boolean := true;
BEGIN
  BEGIN
    PERFORM set_config('default_toast_compression', 'lz4', true);
  EXCEPTION WHEN OTHERS THEN
    use_lz4 := false;
  END;

  -- Compress every remaining variable-length column across all public tables (including citext, text[], char(n), daterange)
  FOR col IN
    SELECT c.relname AS table_name, a.attname AS column_name, a.attstorage
      FROM pg_attribute a
      JOIN pg_class c ON c.oid = a.attrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relkind = 'r'
       AND a.attnum > 0
       AND NOT a.attisdropped
       AND a.attlen = -1
       AND a.attstorage IN ('x', 'e', 'm')
       AND a.attcompression <> 'l'
  LOOP
    IF col.attstorage <> 'x' THEN
      EXECUTE format(
        'ALTER TABLE %I ALTER COLUMN %I SET STORAGE EXTENDED',
        col.table_name,
        col.column_name
      );
    END IF;
    IF use_lz4 THEN
      EXECUTE format(
        'ALTER TABLE %I ALTER COLUMN %I SET COMPRESSION lz4',
        col.table_name,
        col.column_name
      );
    END IF;
  END LOOP;

  -- Ensure every public table with varlena columns uses toast_tuple_target = 128
  FOR tbl IN
    SELECT DISTINCT c.relname AS table_name
      FROM pg_attribute a
      JOIN pg_class c ON c.oid = a.attrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relkind = 'r'
       AND a.attnum > 0
       AND NOT a.attisdropped
       AND a.attlen = -1
  LOOP
    EXECUTE format('ALTER TABLE %I SET (toast_tuple_target = 128)', tbl.table_name);
  END LOOP;
END $$;

-- Aggressive autovacuum on update-heavy OLTP tables to prevent MVCC dead-tuple bloat
ALTER TABLE bookings SET (
  autovacuum_vacuum_scale_factor = 0.05,
  autovacuum_analyze_scale_factor = 0.02
);
ALTER TABLE identity_documents SET (
  autovacuum_vacuum_scale_factor = 0.05,
  autovacuum_analyze_scale_factor = 0.02
);
ALTER TABLE availability_blocks SET (
  autovacuum_vacuum_scale_factor = 0.05,
  autovacuum_analyze_scale_factor = 0.02
);
ALTER TABLE payments SET (
  fillfactor = 90,
  autovacuum_vacuum_scale_factor = 0.05,
  autovacuum_analyze_scale_factor = 0.02
);
ALTER TABLE notification_outbox SET (
  autovacuum_vacuum_scale_factor = 0.05,
  autovacuum_analyze_scale_factor = 0.02
);

-- Covering & partial indexes for hot paths (fast index-only scans, minimal disk footprint)
CREATE INDEX IF NOT EXISTS idx_vehicles_active_catalog
  ON vehicles (type, name)
  INCLUDE (partner_id, seats, engine_cc, transmission)
  WHERE status = 'ACTIVE';

CREATE INDEX IF NOT EXISTS idx_vrates_vehicle_latest
  ON vehicle_rates (vehicle_id, created_at DESC)
  INCLUDE (vehicle_daily_idr, driver_daily_idr, deposit_idr);

CREATE INDEX IF NOT EXISTS idx_idoc_booking_lookup
  ON identity_documents (booking_id, doc_type, attempt_no DESC)
  INCLUDE (status, reject_reason_code);

-- Minimal-size BRIN index for append-only audit_logs time-range queries
CREATE INDEX IF NOT EXISTS idx_audit_occurred_brin
  ON audit_logs USING brin (occurred_at)
  WITH (pages_per_range = 32);

-- Fast expiry cleanup and missing FK indexes on queried joins
CREATE INDEX IF NOT EXISTS idx_idem_expires ON idempotency_keys (expires_at);
CREATE INDEX IF NOT EXISTS idx_outbox_booking ON notification_outbox (booking_id);
CREATE INDEX IF NOT EXISTS idx_outbox_cleanup
  ON notification_outbox (created_at)
  WHERE status IN ('SENT', 'DONE');
CREATE INDEX IF NOT EXISTS idx_payout_items_booking ON payout_items (booking_id);
CREATE INDEX IF NOT EXISTS idx_ext_services_booking ON external_services (booking_id);
CREATE INDEX IF NOT EXISTS idx_refunds_payment ON refunds (payment_id);
