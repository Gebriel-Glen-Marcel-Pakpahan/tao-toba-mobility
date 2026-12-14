# Keputusan Teknis (DECISIONS.md)

| ID | Keputusan | Alasan | Sumber kosong | Cara membatalkan |
|---|---|---|---|---|
| DEC-01 | Pakai PostgreSQL 18 lokal (`pg` driver) dengan SQL murni dari PRD 4.2 | Constraint `EXCLUDE USING gist` pada `availability_blocks` dan `vehicle_rates` butuh PostgreSQL asli tanpa ORM yang membatasi | `OI-8` | Ganti `DATABASE_URL` ke Supabase/Neon PG15+ |
| DEC-02 | Tambah kolom `voucher_token` & `voucher_expires_at` di `bookings` dan tabel `policy_configs` | F4 butuh URL `/voucher/{token}` dengan TTL 30 hari; Non-Negotiable #10 melarang hardcode nilai kebijakan | PRD 4.2 tidak mencantumkan kolom token voucher | Migrasi turun kolom/tabel |
| DEC-03 | Password hash memakai `crypto.argon2Sync('argon2id')` bawaan Node 26 | Penuhi PRD F2 (`argon2id`) tanpa kompilasi native C++ di Windows | `OI-8` | Ganti ke paket `argon2` jika pindah ke Node < 24 |
| DEC-04 | Token auth, quote, dan TOTP RFC 6238 memakai `node:crypto` HMAC murni | Kurangi dependensi sesuai prinsip ponytail | `OI-8` | Tukar ke `jose`/`otplib` bila butuh JWK rotation |
| DEC-05 | Matriks hak akses diturunkan dari kolom Auth PRD 4.5 dan AC-11.2 | PRD bagian 5.2 tidak ada di berkas | PRD 5.2 hilang | Perbarui `src/lib/rbac.ts` saat PRD 5.2 tersedia |
| DEC-06 | Alert ALR-05/06/07/09/10/11/13 dicatat sebagai JSON log level `alert` + baris outbox ke `ALERT_ONCALL_EMAIL` | Definisi lengkap ALR tidak ada di berkas PRD | PRD lampiran ALR hilang | Sambungkan webhook ke Slack/WA ops saat produksi |
| DEC-07 | Penyimpanan file dev di `./storage` terisolasi dengan validasi magic bytes JPEG/PNG dan batas 5 MB | MinIO/ClamAV tidak terpasang (Docker tidak tersedia di mesin lokal) | `OI-8` | Ganti `src/lib/storage.ts` ke S3/R2 + ClamAV saat Docker/cloud aktif |
| DEC-08 | Desain mengunci Visual Opsi 1 (`ui_concept_1_glassmorphism.jpg`) + `LOGO.jpeg` | Pilihan eksplisit pemilik produk | `DESIGN_CHOICE` | Ganti token warna di `src/app/globals.css` |
