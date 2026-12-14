# Tao Toba Mobility

Platform web rental kendaraan wisata Danau Toba (Next.js App Router, TypeScript strict, PostgreSQL 18, Visual Opsi 1 Minimalism + Glassmorphism).

## Prasyarat
- Node.js v24+ (teruji di v26.13.0 dengan `argon2id` bawaan)
- PostgreSQL 18 lokal (`C:\Program Files\PostgreSQL\18`) atau cloud PostgreSQL 15+

## Menjalankan Secara Lokal

1. Salin `.env.example` menjadi `.env` dan isi password PostgreSQL lokal Anda pada `DATABASE_URL`:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Buat database `tao_toba_mobility` di PostgreSQL 18 (jika belum ada):
   ```powershell
   & "C:\Program Files\PostgreSQL\18\bin\createdb.exe" -h 127.0.0.1 -U postgres tao_toba_mobility
   ```
3. Jalankan migrasi skema (DDL PRD 4.2 + `EXCLUDE USING gist`) dan seed data (5 mitra, 9 unit armada, 4 akun staf, 1 demo pelanggan):
   ```powershell
   npm run db:migrate
   npm run db:seed
   ```
   Catat **TOTP Secret** staf yang tercetak di terminal saat seed untuk login ke `/admin`.
4. Jalankan server pengembangan (dan worker latar belakang di terminal terpisah):
   ```powershell
   npm run dev
   npm run worker
   ```
5. Buka `http://localhost:3000/kendaraan` (publik) dan `http://localhost:3000/admin` (panel admin).

## Menjalankan Test

```powershell
npm test
npm run typecheck
npm run build
```

## Langkah Sebelum Produksi (Gate 0 & Gate 2 — `epic.md` §15)
- [ ] **OI-1 (Legal):** Konfirmasi status pelat & izin penyewaan kendaraan ke Dinas Perhubungan.
- [ ] **OI-2 (Payment Gateway):** Ganti `FakeGateway` di `src/lib/gateway.ts` ke adapter Midtrans/Xendit produksi dan isi secret webhook asli.
- [ ] **OI-3 & OI-4:** Finalisasi porsi bagi hasil mitra (`PUT /api/v1/admin/revenue-share-params`) dan angka kebijakan refund/deposit di tabel `policy_configs`.
- [ ] **OI-7 (Privasi UU PDP 27/2022):** Review teks hukum di `src/app/syarat-kebijakan/page.tsx` dan jadwalkan `npm run worker` (cron 02.00 WIB).
- [ ] **OI-8 (Storage & Email):** Pindahkan `src/lib/storage.ts` ke S3/R2 bucket privat + ClamAV, dan sambungkan outbox email ke SMTP/Resend/SES dengan SPF/DKIM/DMARC.
- [ ] Ganti seluruh secret di `.env` (`APP_ENCRYPTION_KEY`, `*_SECRET`) dengan kunci produksi acak 32+ byte.
