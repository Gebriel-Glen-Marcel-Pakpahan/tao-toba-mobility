-- Compress all text, varchar, jsonb, and bytea storage in PostgreSQL using LZ4 TOAST + low toast_tuple_target (128 bytes)
-- Also apply fillfactor=90 on update-heavy tables to prevent MVCC dead-tuple bloat,
-- and add a partial GiST index on availability_blocks for fast rental schedule range queries.

DO $$
DECLARE
  col record;
  tbl record;
  use_lz4 boolean := true;
BEGIN
  -- Detect whether this PostgreSQL build supports LZ4 TOAST compression
  BEGIN
    PERFORM set_config('default_toast_compression', 'lz4', true);
  EXCEPTION WHEN OTHERS THEN
    use_lz4 := false;
  END;

  IF use_lz4 THEN
    BEGIN
      EXECUTE format('ALTER DATABASE %I SET default_toast_compression = ''lz4''', current_database());
    EXCEPTION WHEN insufficient_privilege THEN
      -- Managed roles without ALTER DATABASE privilege still get per-column compression below
      NULL;
    END;
  END IF;

  -- Compress every variable-length text, varchar, citext, jsonb, and bytea column across all public tables
  FOR col IN
    SELECT table_name, column_name
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND data_type IN ('text', 'character varying', 'jsonb', 'bytea')
  LOOP
    EXECUTE format(
      'ALTER TABLE %I ALTER COLUMN %I SET STORAGE EXTENDED',
      col.table_name,
      col.column_name
    );
    IF use_lz4 THEN
      EXECUTE format(
        'ALTER TABLE %I ALTER COLUMN %I SET COMPRESSION lz4',
        col.table_name,
        col.column_name
      );
    END IF;
  END LOOP;

  -- Lower TOAST compression threshold from 2040B to 128B on tables holding text/JSONB/bytea payloads
  FOR tbl IN
    SELECT DISTINCT table_name
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND data_type IN ('text', 'character varying', 'jsonb', 'bytea')
  LOOP
    EXECUTE format('ALTER TABLE %I SET (toast_tuple_target = 128)', tbl.table_name);
  END LOOP;
END $$;

-- Prevent HOT update bloat on frequently updated operational tables
ALTER TABLE bookings            SET (fillfactor = 90);
ALTER TABLE identity_documents  SET (fillfactor = 90);
ALTER TABLE notification_outbox SET (fillfactor = 90);
ALTER TABLE availability_blocks SET (fillfactor = 90);

-- Fast partial GiST index for rental schedule timeline queries (month overlap lookups)
CREATE INDEX IF NOT EXISTS idx_blocks_active_period
  ON availability_blocks USING gist (period)
  WHERE released_at IS NULL;
