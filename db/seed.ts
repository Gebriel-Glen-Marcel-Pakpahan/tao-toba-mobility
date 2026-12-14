import { withTransaction, closePool } from "../src/lib/db";
import { encryptAesGcm, generateTotpSecret, hashPassword } from "../src/lib/crypto";

const DEV_STAFF_PASSWORD = process.env.SEED_STAFF_PASSWORD ?? "TobaAdmin2026!";
const DEV_CUSTOMER_PASSWORD = process.env.SEED_CUSTOMER_PASSWORD ?? "WisataToba2026!";

const PARTNERS = [
  { name: "Tuk-tuk Rental", phone: "+6281261000001", bank: "BRI", acc: "102001001122334", holder: "Berman Sinaga" },
  { name: "Samosir Jaya", phone: "+6281261000002", bank: "BNI", acc: "0456789123", holder: "Roida Samosir" },
  { name: "Horas Motor", phone: "+6281261000003", bank: "Mandiri", acc: "1070012345678", holder: "Pardamean Nainggolan" },
  { name: "Toba Trans", phone: "+6281261000004", bank: "BCA", acc: "8290123456", holder: "Marudut Simanjuntak" },
  { name: "Balige Auto", phone: "+6281261000005", bank: "BRI", acc: "102001009988776", holder: "Saut Siahaan" },
] as const;

const VEHICLES = [
  { partnerIdx: 0, type: "MOTOR", name: "Honda Vario 125 CBS", plate: "BB 2101 TBM", cc: 125, seats: 2, photo: "/images/motor-vario-cbs.webp", daily: 100000, driver: 0, deposit: 300000 },
  { partnerIdx: 0, type: "MOTOR", name: "Honda Vario 125 ISS", plate: "BB 2102 TBM", cc: 125, seats: 2, photo: "/images/motor-vario-iss.webp", daily: 100000, driver: 0, deposit: 300000 },
  { partnerIdx: 1, type: "MOTOR", name: "Honda Beat Deluxe 110", plate: "BB 2201 TBM", cc: 110, seats: 2, photo: "/images/motor-beat-deluxe.webp", daily: 100000, driver: 0, deposit: 300000 },
  { partnerIdx: 1, type: "MOTOR", name: "Honda Beat Street 110", plate: "BB 2202 TBM", cc: 110, seats: 2, photo: "/images/motor-beat-street.webp", daily: 100000, driver: 0, deposit: 300000 },
  { partnerIdx: 2, type: "MOTOR", name: "Honda Scoopy Prestige 110", plate: "BB 2301 TBM", cc: 110, seats: 2, photo: "/images/motor-scoopy-prestige.webp", daily: 100000, driver: 0, deposit: 300000 },
  { partnerIdx: 2, type: "MOTOR", name: "Honda Vario 125 Matte Black", plate: "BB 2302 TBM", cc: 125, seats: 2, photo: "/images/motor-vario-matte-black.webp", daily: 100000, driver: 0, deposit: 300000 },
  { partnerIdx: 3, type: "MPV", name: "Toyota Avanza 1.5 G", plate: "BB 1401 TBM", cc: 1496, seats: 7, photo: "/images/mpv-avanza-g.webp", daily: 400000, driver: 250000, deposit: 1000000 },
  { partnerIdx: 3, type: "MPV", name: "Daihatsu Xenia 1.5 R", plate: "BB 1402 TBM", cc: 1496, seats: 7, photo: "/images/mpv-xenia-r.webp", daily: 400000, driver: 250000, deposit: 1000000 },
  { partnerIdx: 4, type: "MPV", name: "Toyota Innova Zenix G", plate: "BB 1501 TBM", cc: 1987, seats: 7, photo: "/images/mpv-innova-zenix.webp", daily: 400000, driver: 250000, deposit: 1000000 },
] as const;

const STAFF = [
  { email: "superadmin@taotoba.id", name: "Ervinna Christine Debora", role: "SUPER_ADMIN" },
  { email: "admin@taotoba.id", name: "Gebriel Marcel Glen Pakpahan", role: "ADMIN_OPS" },
  { email: "lapangan@taotoba.id", name: "Immanuel Simare Mare", role: "FIELD_STAFF" },
  { email: "keuangan@taotoba.id", name: "Angrini Necy Sirait", role: "FINANCE" },
] as const;

async function runSeed(): Promise<void> {
  const printedTotp: Array<{ email: string; role: string; totpSecret: string }> = [];

  await withTransaction(async (client) => {
    // 1. Staff accounts
    let superAdminId = "";
    for (const s of STAFF) {
      const existing = await client.query<{ id: string }>(
        `SELECT id FROM staff_users WHERE email = $1`,
        [s.email]
      );
      if (existing.rows[0]) {
        if (s.role === "SUPER_ADMIN") superAdminId = existing.rows[0].id;
        continue;
      }
      const totpSecret = generateTotpSecret();
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO staff_users (email, full_name, role, password_hash, totp_secret_enc)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [s.email, s.name, s.role, hashPassword(DEV_STAFF_PASSWORD), encryptAesGcm(totpSecret)]
      );
      if (s.role === "SUPER_ADMIN") superAdminId = inserted.rows[0]!.id;
      printedTotp.push({ email: s.email, role: s.role, totpSecret });
    }

    // 2. Revenue share parameters (PRD BR-07: 30% partner / 70% business)
    await client.query(
      `INSERT INTO revenue_share_params (
         partner_share_pct, business_share_pct, referral_reward_pct, external_commission_pct, effective_from, created_by
       ) VALUES (30.00, 70.00, 10.00, 10.00, '2026-01-01', $1)
       ON CONFLICT (effective_from) DO NOTHING`,
      [superAdminId]
    );

    // 3. Policy configs (PRD OI-4 [U] defaults)
    await client.query(
      `INSERT INTO policy_configs (key, value_json) VALUES
         ('refund_policy', '{"fullRefundHours":48,"partialRefundHours":24,"partialRefundPercent":50}'::jsonb),
         ('timing_policy', '{"holdVerificationHours":12,"paymentTtlMinutes":60,"lateToleranceMinutes":60,"minLeadHours":12,"maxActivePrepaidBookings":2}'::jsonb)
       ON CONFLICT (key) DO NOTHING`
    );

    // 4. Partners
    const partnerIds: string[] = [];
    for (const p of PARTNERS) {
      const existing = await client.query<{ id: string }>(
        `SELECT id FROM partners WHERE phone = $1`,
        [p.phone]
      );
      if (existing.rows[0]) {
        partnerIds.push(existing.rows[0].id);
        continue;
      }
      const ins = await client.query<{ id: string }>(
        `INSERT INTO partners (name, phone, bank_name, bank_account_no_enc, bank_account_holder, agreement_signed_at)
         VALUES ($1, $2, $3, $4, $5, '2026-11-01')
         RETURNING id`,
        [p.name, p.phone, p.bank, encryptAesGcm(p.acc), p.holder]
      );
      partnerIds.push(ins.rows[0]!.id);
    }

    // 5. Vehicles & rates (9 units)
    for (const v of VEHICLES) {
      const existing = await client.query<{ id: string }>(
        `SELECT id FROM vehicles WHERE plate_no = $1`,
        [v.plate]
      );
      let vehicleId = existing.rows[0]?.id;
      if (!vehicleId) {
        const ins = await client.query<{ id: string }>(
          `INSERT INTO vehicles (
             partner_id, type, name, plate_no, plate_class, seats, engine_cc, transmission,
             stnk_expiry, tax_expiry, insurance_expiry, photo_keys, status
           ) VALUES ($1, $2, $3, $4, 'PRIBADI', $5, $6, 'MATIC', '2028-12-31', '2027-12-31', '2027-12-31', $7, 'ACTIVE')
           RETURNING id`,
          [
            partnerIds[v.partnerIdx],
            v.type,
            v.name,
            v.plate,
            v.seats,
            v.cc,
            [v.photo, v.photo, v.photo],
          ]
        );
        vehicleId = ins.rows[0]!.id;
      }

      const rateExists = await client.query(
        `SELECT 1 FROM vehicle_rates WHERE vehicle_id = $1 LIMIT 1`,
        [vehicleId]
      );
      if (rateExists.rowCount === 0) {
        await client.query(
          `INSERT INTO vehicle_rates (vehicle_id, vehicle_daily_idr, driver_daily_idr, deposit_idr, valid_during, season_tag, created_by)
           VALUES ($1, $2, $3, $4, daterange('2026-01-01', '2030-01-01', '[)'), 'NORMAL', $5)`,
          [vehicleId, v.daily, v.driver, v.deposit, superAdminId]
        );
      }
    }

    // 6. Referral partners & codes
    const refPartners = [
      { name: "Penginapan Tuktuk Indah", type: "PENGINAPAN", phone: "+6281262000001", code: "TUKTUK01" },
      { name: "Pemandu Wisata Samosir", type: "PEMANDU", phone: "+6281262000002", code: "TOBAGUIDE" },
    ] as const;

    for (const rp of refPartners) {
      const codeExists = await client.query(`SELECT 1 FROM referral_codes WHERE code = $1`, [rp.code]);
      if (codeExists.rowCount && codeExists.rowCount > 0) continue;
      const insRp = await client.query<{ id: string }>(
        `INSERT INTO referral_partners (name, type, phone) VALUES ($1, $2, $3) RETURNING id`,
        [rp.name, rp.type, rp.phone]
      );
      await client.query(
        `INSERT INTO referral_codes (code, referral_partner_id) VALUES ($1, $2)`,
        [rp.code, insRp.rows[0]!.id]
      );
    }

    // 7. Verified demo customer for quick testing
    await client.query(
      `INSERT INTO customers (email, email_verified_at, password_hash, full_name, phone, birth_date)
       VALUES ('wisatawan@example.com', now(), $1, 'Budi Santoso', '+6281234567890', '1994-05-15')
       ON CONFLICT (email) DO NOTHING`,
      [hashPassword(DEV_CUSTOMER_PASSWORD)]
    );
  });

  process.stdout.write("Seed selesai: 5 mitra, 9 kendaraan, 4 staf, 2 referral partner, 1 demo pelanggan.\n");
  process.stdout.write(`Demo pelanggan: wisatawan@example.com / ${DEV_CUSTOMER_PASSWORD}\n`);
  process.stdout.write(`Password staf dev: ${DEV_STAFF_PASSWORD}\n`);
  if (printedTotp.length > 0) {
    process.stdout.write("TOTP Secret staf baru (simpan untuk authenticator / login /admin):\n");
    for (const t of printedTotp) {
      process.stdout.write(`  - ${t.email} (${t.role}): ${t.totpSecret}\n`);
    }
  }
  await closePool();
}

runSeed().catch((err) => {
  process.stderr.write(`Seed gagal: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
