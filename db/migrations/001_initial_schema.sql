-- Tao Toba Mobility: Initial Schema (PRD v1.0-draft Section 4.2)
-- PostgreSQL 15+ (tested on PostgreSQL 18)

CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS citext;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version    text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);

-- Mitra pemilik kendaraan
CREATE TABLE partners (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name                  varchar(100) NOT NULL,
  phone                 varchar(16)  NOT NULL,
  bank_name             varchar(50),
  bank_account_no_enc   bytea,
  bank_account_holder   varchar(100),
  agreement_signed_at   date,
  status                text NOT NULL DEFAULT 'ACTIVE'
                        CHECK (status IN ('ACTIVE','SUSPENDED','ENDED')),
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE vehicles (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id       uuid NOT NULL REFERENCES partners(id),
  type             text NOT NULL CHECK (type IN ('MOTOR','MPV')),
  name             varchar(80) NOT NULL,
  plate_no         varchar(12) NOT NULL UNIQUE,
  plate_class      text NOT NULL CHECK (plate_class IN ('PRIBADI','SEWA')),
  seats            smallint NOT NULL CHECK (seats BETWEEN 2 AND 8),
  engine_cc        smallint,
  transmission     text CHECK (transmission IN ('MATIC','MANUAL')),
  stnk_expiry      date NOT NULL,
  tax_expiry       date NOT NULL,
  insurance_expiry date,
  photo_keys       text[] NOT NULL DEFAULT '{}',
  status           text NOT NULL DEFAULT 'ACTIVE'
                   CHECK (status IN ('ACTIVE','MAINTENANCE','INACTIVE')),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_vehicles_type_status ON vehicles (type, status);
CREATE INDEX idx_vehicles_partner     ON vehicles (partner_id);

-- Tarif per kendaraan per periode (musiman). Tidak boleh tumpang tindih.
CREATE TABLE vehicle_rates (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id            uuid NOT NULL REFERENCES vehicles(id),
  vehicle_daily_idr     bigint NOT NULL CHECK (vehicle_daily_idr > 0),
  driver_daily_idr      bigint NOT NULL DEFAULT 0 CHECK (driver_daily_idr >= 0),
  deposit_idr           bigint NOT NULL CHECK (deposit_idr >= 0),
  valid_during          daterange NOT NULL,
  season_tag            text,
  created_by            uuid,
  created_at            timestamptz NOT NULL DEFAULT now(),
  EXCLUDE USING gist (vehicle_id WITH =, valid_during WITH &&)
);
CREATE INDEX idx_vehicle_rates_vehicle ON vehicle_rates (vehicle_id);

CREATE TABLE customers (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email               citext NOT NULL UNIQUE,
  email_verified_at   timestamptz,
  password_hash       text NOT NULL,
  full_name           varchar(100) NOT NULL,
  phone               varchar(16) NOT NULL,
  birth_date          date,
  member_tier         text NOT NULL DEFAULT 'NONE' CHECK (member_tier IN ('NONE','SILVER','GOLD')),
  completed_bookings  int NOT NULL DEFAULT 0,
  completed_days      int NOT NULL DEFAULT 0,
  status              text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','BLOCKED','DELETED')),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_customers_phone ON customers (phone);

CREATE TABLE staff_users (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email           citext NOT NULL UNIQUE,
  full_name       varchar(100) NOT NULL,
  role            text NOT NULL CHECK (role IN ('SUPER_ADMIN','ADMIN_OPS','FIELD_STAFF','FINANCE')),
  password_hash   text NOT NULL,
  totp_secret_enc bytea,
  is_active       boolean NOT NULL DEFAULT true,
  last_login_at   timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE revenue_share_params (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_share_pct       numeric(5,2) NOT NULL CHECK (partner_share_pct BETWEEN 0 AND 100),
  business_share_pct      numeric(5,2) NOT NULL,
  referral_reward_pct     numeric(5,2) NOT NULL DEFAULT 10.00,
  external_commission_pct numeric(5,2) NOT NULL DEFAULT 10.00,
  effective_from          date NOT NULL UNIQUE,
  created_by              uuid NOT NULL REFERENCES staff_users(id),
  created_at              timestamptz NOT NULL DEFAULT now(),
  CHECK (partner_share_pct + business_share_pct = 100)
);

-- Konfigurasi kebijakan dinamis agar nilai [U] tidak hardcoded di kode (Non-Negotiable #10)
CREATE TABLE policy_configs (
  key        text PRIMARY KEY,
  value_json jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE referral_partners (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name                varchar(100) NOT NULL,
  type                text NOT NULL CHECK (type IN ('PENGINAPAN','PEMANDU','AGEN_TRAVEL')),
  phone               varchar(16),
  bank_name           varchar(50),
  bank_account_no_enc bytea,
  status              text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','ENDED'))
);

CREATE TABLE referral_codes (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code                varchar(12) NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9]{4,12}$'),
  customer_id         uuid REFERENCES customers(id),
  referral_partner_id uuid REFERENCES referral_partners(id),
  status              text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','DISABLED')),
  created_at          timestamptz NOT NULL DEFAULT now(),
  CHECK ((customer_id IS NOT NULL)::int + (referral_partner_id IS NOT NULL)::int = 1)
);

CREATE TABLE bookings (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code                  varchar(16) NOT NULL UNIQUE,
  customer_id           uuid NOT NULL REFERENCES customers(id),
  vehicle_id            uuid NOT NULL REFERENCES vehicles(id),
  scheme                text NOT NULL CHECK (scheme IN ('LEPAS_KUNCI','DENGAN_SOPIR')),
  start_at              timestamptz NOT NULL,
  end_at                timestamptz NOT NULL,
  start_date            date NOT NULL,
  end_date              date NOT NULL,
  rental_days           smallint NOT NULL CHECK (rental_days BETWEEN 1 AND 30),
  pickup_point          varchar(200) NOT NULL,
  status                text NOT NULL DEFAULT 'DRAFT' CHECK (status IN (
                          'DRAFT','MENUNGGU_VERIFIKASI','DOKUMEN_DITOLAK','MENUNGGU_PEMBAYARAN',
                          'KEDALUWARSA','DIBAYAR','DIKONFIRMASI','BERJALAN','SELESAI',
                          'DIBATALKAN','DIREFUND')),
  status_reason         text,
  vehicle_subtotal_idr  bigint NOT NULL CHECK (vehicle_subtotal_idr >= 0),
  driver_subtotal_idr   bigint NOT NULL DEFAULT 0 CHECK (driver_subtotal_idr >= 0),
  discount_type         text CHECK (discount_type IN
                          ('SILVER','GOLD','NEW_USER','REFERRAL_FRIEND','REFERRAL_GIVER','LOW_SEASON','WEEKLY')),
  discount_idr          bigint NOT NULL DEFAULT 0 CHECK (discount_idr >= 0),
  total_idr             bigint NOT NULL,
  deposit_idr           bigint NOT NULL CHECK (deposit_idr >= 0),
  referral_code_id      uuid REFERENCES referral_codes(id),
  share_param_id        uuid REFERENCES revenue_share_params(id),
  price_snapshot        jsonb NOT NULL,
  voucher_token         varchar(64) UNIQUE,
  voucher_expires_at    timestamptz,
  confirmed_at          timestamptz,
  paid_at               timestamptz,
  completed_at          timestamptz,
  cancelled_at          timestamptz,
  version               int NOT NULL DEFAULT 1,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date > start_date),
  CHECK (end_at > start_at),
  CHECK (total_idr = vehicle_subtotal_idr + driver_subtotal_idr - discount_idr)
);
CREATE INDEX idx_bookings_customer      ON bookings (customer_id, created_at DESC);
CREATE INDEX idx_bookings_vehicle_dates ON bookings (vehicle_id, start_date, end_date);
CREATE INDEX idx_bookings_status        ON bookings (status, created_at);
CREATE INDEX idx_bookings_open_queue    ON bookings (created_at)
  WHERE status IN ('MENUNGGU_VERIFIKASI','MENUNGGU_PEMBAYARAN');

-- Sumber kebenaran ketersediaan. Periode setengah terbuka [start, end).
CREATE TABLE availability_blocks (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id  uuid NOT NULL REFERENCES vehicles(id),
  booking_id  uuid REFERENCES bookings(id),
  kind        text NOT NULL CHECK (kind IN ('HOLD','CONFIRMED','MAINTENANCE')),
  period      daterange NOT NULL,
  expires_at  timestamptz,
  released_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (kind <> 'HOLD' OR expires_at IS NOT NULL),
  CHECK (kind = 'MAINTENANCE' OR booking_id IS NOT NULL),
  EXCLUDE USING gist (vehicle_id WITH =, period WITH &&) WHERE (released_at IS NULL)
);
CREATE INDEX idx_blocks_expiry  ON availability_blocks (expires_at)
  WHERE kind = 'HOLD' AND released_at IS NULL;
CREATE INDEX idx_blocks_booking ON availability_blocks (booking_id);

CREATE TABLE booking_extensions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id   uuid NOT NULL REFERENCES bookings(id),
  extra_days   smallint NOT NULL CHECK (extra_days BETWEEN 1 AND 7),
  new_end_at   timestamptz NOT NULL,
  amount_idr   bigint NOT NULL CHECK (amount_idr >= 0),
  status       text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PAID','EXPIRED','CANCELLED')),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_extension_pending ON booking_extensions (booking_id) WHERE status = 'PENDING';

CREATE TABLE identity_documents (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id         uuid NOT NULL REFERENCES bookings(id),
  doc_type           text NOT NULL CHECK (doc_type IN ('KTP','SIM')),
  attempt_no         smallint NOT NULL DEFAULT 1 CHECK (attempt_no BETWEEN 1 AND 3),
  storage_key        text,
  sha256             char(64),
  mime_type          text CHECK (mime_type IN ('image/jpeg','image/png')),
  size_bytes         int CHECK (size_bytes BETWEEN 1 AND 5242880),
  nik_enc            bytea,
  nik_last4          char(4),
  sim_class          text CHECK (sim_class IN ('A','C')),
  sim_expiry         date,
  status             text NOT NULL DEFAULT 'UPLOADED'
                     CHECK (status IN ('UPLOADED','APPROVED','REJECTED','PURGED')),
  reject_reason_code text CHECK (reject_reason_code IN
                       ('BLUR','EXPIRED_SIM','NAME_MISMATCH','WRONG_SIM_CLASS','INCOMPLETE','OTHER')),
  reject_note        varchar(300),
  reviewed_by        uuid REFERENCES staff_users(id),
  reviewed_at        timestamptz,
  purge_after        date,
  purged_at          timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (booking_id, doc_type, attempt_no)
);
CREATE INDEX idx_idoc_queue ON identity_documents (created_at) WHERE status = 'UPLOADED';
CREATE INDEX idx_idoc_purge ON identity_documents (purge_after) WHERE purged_at IS NULL;

CREATE TABLE consents (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id    uuid NOT NULL REFERENCES customers(id),
  booking_id     uuid REFERENCES bookings(id),
  purpose        text NOT NULL CHECK (purpose IN ('IDENTITY_VERIFICATION','TERMS')),
  policy_version varchar(20) NOT NULL,
  granted        boolean NOT NULL,
  granted_at     timestamptz NOT NULL DEFAULT now(),
  ip             inet,
  user_agent     varchar(300)
);
CREATE INDEX idx_consents_customer ON consents (customer_id);
CREATE INDEX idx_consents_booking  ON consents (booking_id);

CREATE TABLE payments (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id         uuid NOT NULL REFERENCES bookings(id),
  extension_id       uuid REFERENCES booking_extensions(id),
  purpose            text NOT NULL CHECK (purpose IN ('BOOKING','EXTENSION','LATE_FEE')),
  rental_idr         bigint NOT NULL CHECK (rental_idr >= 0),
  deposit_idr        bigint NOT NULL DEFAULT 0 CHECK (deposit_idr >= 0),
  amount_idr         bigint NOT NULL CHECK (amount_idr = rental_idr + deposit_idr),
  gateway_invoice_id text UNIQUE,
  external_id        varchar(40) NOT NULL UNIQUE,
  method             text,
  status             text NOT NULL DEFAULT 'PENDING'
                     CHECK (status IN ('PENDING','PAID','EXPIRED','FAILED','MISMATCH','REFUNDED','PARTIAL_REFUND')),
  fee_idr            bigint,
  expires_at         timestamptz NOT NULL,
  paid_at            timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_payments_booking ON payments (booking_id);
CREATE INDEX idx_payments_pending ON payments (expires_at) WHERE status = 'PENDING';

CREATE TABLE deposits (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id    uuid NOT NULL UNIQUE REFERENCES bookings(id),
  amount_idr    bigint NOT NULL CHECK (amount_idr >= 0),
  deducted_idr  bigint NOT NULL DEFAULT 0 CHECK (deducted_idr BETWEEN 0 AND amount_idr),
  status        text NOT NULL DEFAULT 'HELD'
                CHECK (status IN ('HELD','RETURNED','PARTIALLY_RETURNED','FORFEITED')),
  return_due_at timestamptz,
  decided_by    uuid REFERENCES staff_users(id)
);

CREATE TABLE refunds (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id        uuid NOT NULL REFERENCES bookings(id),
  payment_id        uuid NOT NULL REFERENCES payments(id),
  kind              text NOT NULL CHECK (kind IN
                      ('CANCELLATION','DEPOSIT_RETURN','LATE_PAYMENT','DUPLICATE_PAYMENT','OPERATOR_CANCEL')),
  amount_idr        bigint NOT NULL CHECK (amount_idr > 0),
  status            text NOT NULL DEFAULT 'REQUESTED'
                    CHECK (status IN ('REQUESTED','PROCESSING','SUCCEEDED','FAILED','MANUAL')),
  gateway_refund_id text,
  idempotency_key   uuid NOT NULL UNIQUE,
  failure_reason    text,
  requested_at      timestamptz NOT NULL DEFAULT now(),
  completed_at      timestamptz
);
CREATE INDEX idx_refunds_open    ON refunds (requested_at) WHERE status IN ('REQUESTED','PROCESSING','FAILED');
CREATE INDEX idx_refunds_booking ON refunds (booking_id);

CREATE TABLE webhook_events (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider       text NOT NULL,
  event_id       text NOT NULL,
  event_type     text NOT NULL,
  payload        jsonb NOT NULL,
  signature_ok   boolean NOT NULL,
  status         text NOT NULL DEFAULT 'RECEIVED'
                 CHECK (status IN ('RECEIVED','PROCESSED','IGNORED_DUPLICATE','FAILED')),
  attempts       smallint NOT NULL DEFAULT 0,
  error          text,
  received_at    timestamptz NOT NULL DEFAULT now(),
  processed_at   timestamptz,
  UNIQUE (provider, event_id)
);

CREATE TABLE handovers (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id         uuid NOT NULL REFERENCES bookings(id),
  kind               text NOT NULL CHECK (kind IN ('PICKUP','RETURN')),
  performed_by       uuid NOT NULL REFERENCES staff_users(id),
  performed_at       timestamptz NOT NULL,
  location_text      varchar(200),
  odometer_km        int CHECK (odometer_km BETWEEN 0 AND 999999),
  fuel_level         smallint CHECK (fuel_level BETWEEN 0 AND 8),
  checklist          jsonb NOT NULL,
  customer_ack       boolean NOT NULL DEFAULT false,
  signature_key      text,
  offline_captured   boolean NOT NULL DEFAULT false,
  notes              varchar(2000),
  UNIQUE (booking_id, kind)
);

CREATE TABLE handover_photos (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  handover_id  uuid NOT NULL REFERENCES handovers(id) ON DELETE CASCADE,
  angle        text NOT NULL CHECK (angle IN ('FRONT','REAR','LEFT','RIGHT','DASHBOARD','DAMAGE','OTHER')),
  storage_key  text NOT NULL,
  sha256       char(64) NOT NULL,
  taken_at     timestamptz NOT NULL
);
CREATE INDEX idx_hphotos_handover ON handover_photos (handover_id);

CREATE TABLE cases (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id    uuid NOT NULL REFERENCES bookings(id),
  kind          text NOT NULL CHECK (kind IN ('DAMAGE','LATE_RETURN','ACCIDENT','LOSS','LATE_PAYMENT',
                  'PAYMENT_MISMATCH','LOW_RATING','COMPLAINT','OTHER')),
  severity      text NOT NULL DEFAULT 'MEDIUM' CHECK (severity IN ('LOW','MEDIUM','HIGH')),
  status        text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','IN_PROGRESS','RESOLVED','CLOSED')),
  amount_idr    bigint CHECK (amount_idr >= 0),
  assigned_to   uuid REFERENCES staff_users(id),
  note          varchar(2000),
  opened_at     timestamptz NOT NULL DEFAULT now(),
  due_at        timestamptz,
  closed_at     timestamptz
);
CREATE INDEX idx_cases_open    ON cases (due_at) WHERE status IN ('OPEN','IN_PROGRESS');
CREATE INDEX idx_cases_booking ON cases (booking_id);

CREATE TABLE ratings (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id        uuid NOT NULL UNIQUE REFERENCES bookings(id),
  vehicle_score     smallint NOT NULL CHECK (vehicle_score BETWEEN 1 AND 5),
  service_score     smallint NOT NULL CHECK (service_score BETWEEN 1 AND 5),
  driver_score      smallint CHECK (driver_score BETWEEN 1 AND 5),
  comment           varchar(1000),
  moderation_status text NOT NULL DEFAULT 'PENDING' CHECK (moderation_status IN ('PENDING','APPROVED','HIDDEN')),
  moderated_by      uuid REFERENCES staff_users(id),
  created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE promo_redemptions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES customers(id),
  promo_type  text NOT NULL CHECK (promo_type IN ('NEW_USER','REFERRAL_GIVER_REWARD')),
  booking_id  uuid NOT NULL REFERENCES bookings(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (customer_id, promo_type)
);

CREATE TABLE external_services (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id     uuid NOT NULL REFERENCES bookings(id),
  kind           text NOT NULL CHECK (kind IN ('PEMANDU','PENGINAPAN','AGEN_TRAVEL','LAINNYA')),
  provider_name  varchar(100) NOT NULL,
  value_idr      bigint NOT NULL CHECK (value_idr >= 0),
  commission_pct numeric(5,2) NOT NULL DEFAULT 10.00
);

CREATE TABLE payout_periods (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  period_month  char(7) NOT NULL UNIQUE CHECK (period_month ~ '^[0-9]{4}-[0-9]{2}$'),
  status        text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','CLOSED')),
  closed_by     uuid REFERENCES staff_users(id),
  closed_at     timestamptz
);

CREATE TABLE payout_items (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  period_id       uuid NOT NULL REFERENCES payout_periods(id),
  booking_id      uuid REFERENCES bookings(id),
  line_kind       text NOT NULL CHECK (line_kind IN
                    ('PARTNER_SHARE','DRIVER_WAGE','REFERRAL_REWARD','EXTERNAL_COMMISSION','ADJUSTMENT')),
  recipient_type  text NOT NULL CHECK (recipient_type IN ('PARTNER','DRIVER','REFERRAL_PARTNER','BUSINESS')),
  recipient_id    uuid,
  amount_idr      bigint NOT NULL,
  share_param_id  uuid REFERENCES revenue_share_params(id),
  basis           jsonb NOT NULL,
  status          text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','HELD','PAID')),
  transfer_ref    text,
  paid_at         timestamptz,
  UNIQUE (period_id, booking_id, line_kind, recipient_type, recipient_id)
);
CREATE INDEX idx_payout_period ON payout_items (period_id, recipient_type, recipient_id);

CREATE TABLE notification_outbox (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id      uuid REFERENCES bookings(id),
  channel         text NOT NULL CHECK (channel IN ('EMAIL','WHATSAPP')),
  template        varchar(40) NOT NULL,
  payload         jsonb NOT NULL,
  status          text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','SENT','FAILED','MANUAL_TASK','DONE')),
  attempts        smallint NOT NULL DEFAULT 0,
  next_attempt_at timestamptz,
  sent_at         timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_outbox_due ON notification_outbox (next_attempt_at) WHERE status IN ('PENDING','FAILED');

CREATE TABLE idempotency_keys (
  scope_id        uuid NOT NULL,
  idem_key        uuid NOT NULL,
  request_hash    char(64) NOT NULL,
  response_status smallint NOT NULL,
  response_body   jsonb NOT NULL,
  expires_at      timestamptz NOT NULL,
  PRIMARY KEY (scope_id, idem_key)
);

-- Append-only. Aplikasi hanya diberi hak INSERT dan SELECT.
CREATE TABLE audit_logs (
  id           bigserial PRIMARY KEY,
  occurred_at  timestamptz NOT NULL DEFAULT now(),
  actor_type   text NOT NULL CHECK (actor_type IN ('CUSTOMER','STAFF','SYSTEM')),
  actor_id     uuid,
  action       varchar(60) NOT NULL,
  entity_type  varchar(40) NOT NULL,
  entity_id    uuid,
  before_state jsonb,
  after_state  jsonb,
  ip           inet,
  request_id   uuid
);
CREATE INDEX idx_audit_entity ON audit_logs (entity_type, entity_id, occurred_at);
CREATE INDEX idx_audit_actor  ON audit_logs (actor_id, occurred_at);
REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs FROM PUBLIC;
