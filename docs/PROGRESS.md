# Progres Pembangunan Tao Toba Mobility

## Status Milestone (Tahap 1 MVP)

- [x] M0: Fondasi Next.js 15 + TypeScript strict, skema PostgreSQL 18 (`db/migrations/001_initial_schema.sql`), seed 9 kendaraan + 5 mitra + 4 staf (`db/seed.ts`), kriptografi (`argon2id`, AES-256-GCM, TOTP, HMAC), error handler PRD 4.5, idempotency, rate limit, audit log append-only.
- [x] M1: F1 katalog SSR (`/kendaraan`, `/`), ketersediaan, kalkulator (`POST /api/v1/quotes`), sitemap, schema.org, Visual Opsi 1 Glassmorphism + `LOGO.jpeg` + 5 aset foto.
- [x] M2: F2 autentikasi pelanggan, wizard 5 langkah, unggah dokumen terenkripsi + masking NIK, `POST /bookings/{id}/submit` dengan blok `HOLD` 12 jam.
- [x] M3: F5 panel admin (`/admin`) + TOTP, antrean verifikasi, keputusan dokumen (`reason_code`), URL bertanda tangan 5 menit, batas 3 unggah.
- [x] M4: F3 pembayaran + deposit (`FakeGateway`, `/bayar/[externalId]`, webhook HMAC), F4 e-voucher (`/voucher/[token]` + QR HMAC + print PDF) + tugas WhatsApp `wa.me`.
- [x] M5: F5 lapangan (serah terima + pengembalian, checklist 7 butir, 6-20 foto, tanda tangan canvas, kasus, potongan deposit).
- [x] M6: F6 pembatalan + refund bertingkat (`/pesanan/[id]`), F7 perpanjangan lewat admin.
- [x] M7: F10 rekonsiliasi + ekspor CSV + tutup periode, F11 worker retensi (`src/worker/index.ts`), FR-14 `/panduan-rute`, FR-21 `/syarat-kebijakan`.
- [x] M8: 23 unit test lulus (`npm test`), `tsc --noEmit` lulus, `next build` produksi diverifikasi, `README.md` ditulis.

## Blocker sebelum jalan lokal penuh
- Password user `postgres` di PostgreSQL 18 lokal (`127.0.0.1:5432`) belum diisi di `.env` (salin `.env.example` -> `.env`, buat DB `tao_toba_mobility`, jalankan `npm run db:migrate && npm run db:seed`).
