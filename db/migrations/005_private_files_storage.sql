-- Persistent encrypted + compressed private file storage in Neon PostgreSQL for serverless hosting (Vercel / Netlify)
CREATE TABLE IF NOT EXISTS private_files (
  storage_key text PRIMARY KEY,
  mime_type   text NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png')),
  data        bytea NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
) WITH (toast_tuple_target = 128);

ALTER TABLE private_files ALTER COLUMN storage_key SET STORAGE EXTENDED;
ALTER TABLE private_files ALTER COLUMN data SET STORAGE EXTENDED;

DO $$
BEGIN
  EXECUTE 'ALTER TABLE private_files ALTER COLUMN storage_key SET COMPRESSION lz4';
  EXECUTE 'ALTER TABLE private_files ALTER COLUMN data SET COMPRESSION lz4';
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;
