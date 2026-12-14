# PRD: Platform Web Rental Kendaraan Wisata Toba (Tao Toba Mobility)

| Atribut | Nilai |
|---|---|
| Status | Draft untuk review engineering |
| Versi | v1.0-draft |
| Tanggal | 2026-11-19 |
| Sumber | `epic.md` v0.2 dan `arch.md` v0.2 (ID rujukan: FR, BR, NFR, OI, T) |
| Owner produk | `[TBD]` |
| Reviewer | `[TBD]` (Engineering, Keuangan, Legal/Compliance) |
| Cakupan | Tahap 1 (MVP) dispesifikasikan penuh. Tahap 2 dispesifikasikan cukup untuk estimasi dan desain skema. |

## 0. Isian Placeholder dan Konvensi Dokumen

Tiga placeholder pada permintaan (nama, deskripsi, target pengguna) kosong. Isinya diambil dari `epic.md` dan `arch.md`.

| Placeholder | Isi |
|---|---|
| Nama produk/fitur | Platform Web Rental Kendaraan Wisata Toba, nama usaha Tao Toba Mobility |
| Deskripsi dan tujuan bisnis | Website responsif mobile-first untuk menemukan, memesan, membayar, dan menerima kendaraan sewa (motor matic dan MPV, lepas kunci atau dengan sopir) milik mitra lokal di kawasan Danau Toba. Tujuan bisnis: minimal 50 transaksi selesai selama program PKM-K 4 bulan, 5 mitra dan 9 unit armada, titik impas 17 hari-sewa per bulan pada porsi usaha 70%. |
| Target pengguna | Wisatawan tanpa kendaraan pribadi (backpacker dan keluarga), pemilik kendaraan lokal (mitra), penginapan/pemandu/agen travel (perujuk), serta operator internal (admin, tenaga lapangan/sopir, keuangan). |

**Konvensi**

- `[U]` = usulan PM yang tidak ada di sumber. Setiap angka `[U]` harus disetujui owner sebelum Gate 0 kecuali dinyatakan lain. Daftar lengkap ada di Lampiran A.
- `[TBD]` = belum ditentukan. Blocker dinyatakan eksplisit di Lampiran B.
- Angka tanpa tanda berasal dari sumber atau hasil hitung dari sumber.
- Mata uang: Rupiah, bilangan bulat, tanpa desimal. Disimpan sebagai `BIGINT`.
- Waktu: disimpan UTC (`timestamptz`), ditampilkan WIB (UTC+7). Jam layanan operator: 07.00-21.00 WIB.
- Satuan sewa mengikuti default `CALENDAR_DAY` sampai OI-5 diputuskan. Jumlah hari = tanggal kembali dikurangi tanggal pinjam (BR-01).
- ID baru di dokumen ini: `F1`-`F11` (fitur), `US-x.y` (user story), `EVT-xx` (event), `ALR-xx` (alert), `RSK-xx` (risiko).
- Tahap: **T1** = MVP, soft launch akhir bulan ke-2. **T2** = bulan ke-3 dan ke-4.

---

## 1. Ringkasan Eksekutif dan Batasan Masalah

### 1.1 Pernyataan masalah

Wisatawan Danau Toba yang tidak membawa kendaraan pribadi tidak punya satu kanal untuk membandingkan harga, memeriksa ketersediaan per tanggal, membayar, dan menerima kendaraan sewa. Mereka bertanya langsung di lokasi, menelusuri media sosial satu per satu, atau menerima tawaran calo tanpa kepastian harga dan kondisi kendaraan. Pemilik kendaraan lokal tidak punya kanal pemasaran daring karena sebagian besar belum memiliki website.

Produk ini menyelesaikan enam hal: (1) penemuan lewat Google dan Google Maps, (2) tarif transparan dengan kalkulator otomatis, (3) ketersediaan per kendaraan per tanggal tanpa pemesanan ganda, (4) verifikasi KTP/SIM sebelum pembayaran digital, (5) serah terima dan pengembalian terdokumentasi dengan foto, (6) rekap bagi hasil mitra yang dapat diaudit.

| Bukti | Sumber | Status |
|---|---|---|
| Kunjungan ke kawasan Danau Toba lebih dari 2,5 juta | BPS Sumut 2025 (dikutip di proposal) | Belum diverifikasi ke sumber asli |
| 78% dari 50 wisatawan sulit menemukan info sewa yang terpercaya dan transparan | Survei pendahuluan tim | n=50, lampiran instrumen tidak ada (T-10). Jangan dipakai sebagai dasar target konversi. |
| Pasar musiman (libur sekolah, akhir tahun, festival) | Proposal | Belum divalidasi |

### 1.2 Metrik keberhasilan bisnis (3 sampai 6 bulan pertama)

Bulan 1-2 adalah persiapan dan pembangunan. Soft launch di akhir bulan ke-2, sehingga bulan ke-3 adalah bulan operasi penuh pertama. Program PKM-K berakhir di bulan ke-4. Kolom bulan ke-6 adalah target pasca-program `[U]` dengan okupansi Semester 2 (75% dari target 104 hari-sewa).

Basis hitung: target normal 104 hari-sewa per bulan (72 motor + 32 mobil), kapasitas 270 hari-sewa per bulan (9 unit x 30 hari), okupansi Semester 1 sebesar 55% = 57,2 hari-sewa per bulan, rata-rata 2,25 hari per transaksi (asumsi dari skenario uji, belum divalidasi).

| # | KPI | Baseline | Akhir bulan 3 | Akhir bulan 4 | Akhir bulan 6 | Asal | Sumber data |
|---|---|---|---|---|---|---|---|
| K1 | Transaksi selesai (kumulatif) | 0 | >= 25 | >= 50 (minimum), >= 60 (target internal) | >= 120 | Bulan 4: proposal. Lainnya: `[U]` hasil hitung | Tabel `bookings` status `SELESAI` |
| K2 | Mitra bertanda tangan dan unit aktif | 0 | 5 mitra, 9 unit | 5 mitra, 9 unit | 5 mitra, 9 unit | Proposal | Tabel `partners`, `vehicles` |
| K3 | Hari-sewa selesai per bulan | 0 | >= 57 | >= 57 | >= 78 | Hasil hitung dari 104 x 55% dan 104 x 75% | `SUM(rental_days)` |
| K4 | Komisi usaha per bulan (sebelum diskon dan biaya gateway) | 0 | >= Rp7.700.000 | >= Rp7.700.000 | >= Rp10.500.000 | Hasil hitung: hari-sewa x Rp134.615 | Laporan rekonsiliasi |
| K5 | Titik impas bulanan | n/a | Tercapai (>= 17 hari-sewa) | Tercapai | Tercapai | Proposal, hitung ulang v0.2 | K3 |
| K6 | Verifikasi dokumen selesai <= 2 jam pada jam layanan | n/a | 95% pesanan | 95% | 95% | SLA proposal, persentil `[U]` | `identity_documents` |
| K7 | Balasan admin WhatsApp pertama <= 15 menit (07.00-21.00 WIB) | n/a | 95% pesan | 95% | 95% | SLA proposal, persentil `[U]` | Log WhatsApp |
| K8 | Konversi sesi menjadi pesanan dibayar | n/a | >= 1,0% | >= 1,5% | >= 1,5% | `[U]`, tinjau ulang setelah 4 minggu data | Analitik + `payments` |
| K9 | Pesanan dengan dokumen valid yang akhirnya dibayar | n/a | >= 80% | >= 80% | >= 80% | `[U]` | `bookings` |
| K10 | Rata-rata rating sopir | n/a | n/a (rating mulai T2) | >= 4,5 | >= 4,5 | Proposal | `ratings` |
| K11 | Pemesanan ganda pada kendaraan dan tanggal sama | 0 | 0 | 0 | 0 | `[U]` | Job deteksi (ALR-07) |
| K12 | Insiden akses/kebocoran data identitas | 0 | 0 | 0 | 0 | `[U]` | `audit_logs` |
| K13 | Pesanan selesai dengan selisih rekonsiliasi belum terselesaikan saat tutup periode | n/a | 0 | 0 | 0 | `[U]` | Rekonsiliasi |

### 1.3 Non-goals (tidak dikerjakan pada fase ini)

| Item | Alasan | Ditinjau ulang |
|---|---|---|
| Aplikasi native Android/iOS | Kanal ditetapkan web responsif + WhatsApp | Setelah program |
| Gerai/kantor fisik | Serah terima hanya di titik temu | Setelah program |
| Serah terima di Bandara Silangit dan pelabuhan | Menunggu izin pengelola | Setelah izin terbit |
| Versi bahasa Inggris | Jangka panjang | Setelah program |
| Asuransi perjalanan untuk penyewa | Ditunda. Pemilik menanggung asuransi kendaraan | Setelah program |
| Iklan/sponsor, komisi asuransi, biaya penjemputan luar area, kontrak sewa B2B, antar-jemput gratis | Ada di BMC, tidak ada alur dan tarif di proposal (T-07) | Setelah program |
| Armada di luar 9 unit, destinasi lain, sertifikasi tambahan | Jangka panjang | Setelah program |
| Satu pesanan berisi lebih dari satu kendaraan `[U]` | Menyederhanakan penguncian ketersediaan dan bagi hasil. Pelanggan yang butuh 2 kendaraan membuat 2 pesanan. | Evaluasi di T2 |
| Sewa satu arah (pickup dan return di titik berbeda) `[U]` | Tidak ada tarif dan SOP | Setelah program |
| Pelacakan GPS kendaraan `[U]` | Tidak ada anggaran perangkat | Lihat RSK-08 |
| Portal login mitra pemilik kendaraan `[U]` | Rekap dikirim sebagai ekspor spreadsheet dan WhatsApp | Evaluasi di T2 |
| Penyesuaian tarif musiman otomatis `[U]` | Admin mengubah tarif manual lewat panel | Setelah program |
| Chat dalam aplikasi | Dukungan lewat WhatsApp | Setelah program |

---

## 2. Persona dan User Journey

### 2.1 Persona

| ID | Persona | Profil ringkas | Tujuan utama | Kendala |
|---|---|---|---|---|
| P1 | Wisatawan mandiri (backpacker) | 1-2 orang, tidak punya kendaraan di Toba, menyewa motor matic lepas kunci 1-3 hari, memakai ponsel | Harga jelas, tahu ketersediaan, memesan tanpa tawar-menawar | Koneksi seluler di lokasi wisata tidak dapat diasumsikan stabil `[U]`. Tidak mau memberi KTP asli. |
| P2 | Keluarga/rombongan | 3-7 orang, MPV dengan sopir, sering datang lewat rekomendasi penginapan | Total biaya tetap dan transparan, sopir lokal, bisa perpanjang | Pembayar bukan selalu pengguna ponsel utama |
| P3 | Admin operasional | Operator jam layanan 07.00-21.00 WIB | Memverifikasi dokumen <= 2 jam, mengelola pesanan, menugaskan lapangan | Beban kerja memuncak saat libur |
| P4 | Tenaga lapangan / sopir | Menyerahkan dan menerima kendaraan di titik temu | Mengisi formulir dan foto kondisi dengan cepat | Sinyal lemah, layar kecil, tangan sering sibuk |
| P5 | Mitra pemilik kendaraan | Pemilik motor/mobil lokal, menanggung pajak dan asuransi | Pendapatan bagi hasil yang jelas, kendaraan aman | Tidak terbiasa dengan sistem digital |
| P6 | Mitra referral | Penginapan, pemandu, agen travel | Imbalan 10% dari komisi usaha, tertib dicatat | Atribusi harus bisa dilacak |
| P7 | Staf keuangan | Rekonsiliasi dan transfer bulanan | Laporan bagi hasil yang cocok dengan settlement gateway | Selisih data manual |

### 2.2 Alur pengguna utama (Tahap 1, jalur sukses lepas kunci dan dengan sopir)

Wizard pemesanan dibatasi 5 langkah (FR-05). Pembayaran dilakukan setelah verifikasi dan tidak dihitung sebagai langkah wizard karena terjadi lewat tautan terpisah. Keputusan ini `[U]`: risiko drop-off antara verifikasi dan pembayaran ditangani dengan pengingat otomatis (F3).

| # | Aktor | Aksi | Respons sistem | Status pesanan | Batas waktu |
|---|---|---|---|---|---|
| 1 | Wisatawan | Mencari "rental motor Danau Toba", membuka katalog dari Google atau Maps | Halaman katalog tampil | n/a | LCP <= 2,5 detik (4G) |
| 2 | Wisatawan | Wizard langkah 1: memilih jenis, tanggal pinjam, tanggal kembali, jam ambil, skema | Ketersediaan dan total biaya otomatis (`POST /quotes`) | n/a | Quote berlaku 15 menit |
| 3 | Wisatawan | Langkah 2: login atau daftar (email + password), mengisi nama, NIK, nomor WhatsApp | Akun dibuat, email verifikasi dikirim. Pesanan dibuat berstatus draft. | `DRAFT` | Draft kedaluwarsa 24 jam |
| 4 | Wisatawan | Langkah 3: memasukkan kode (opsional), membaca dan menyetujui syarat sewa (BR-13 s.d. BR-18) dan persetujuan data pribadi | Kode divalidasi. Persetujuan dicatat di `consents`. | `DRAFT` | n/a |
| 5 | Wisatawan | Langkah 4: mengunggah foto KTP (dan SIM untuk lepas kunci) | File divalidasi dan dipindai, disimpan terenkripsi | `DRAFT` | Upload maksimum 30 detik per file |
| 6 | Wisatawan | Langkah 5: menekan "Kirim pesanan" | Ketersediaan dicek ulang, kendaraan dikunci 12 jam, admin diberi notifikasi | `MENUNGGU_VERIFIKASI` | Respons <= 1,2 detik (p99) |
| 7 | Admin | Memeriksa dokumen, menyetujui atau menolak dengan kode alasan | Jika setuju: tagihan gateway dibuat. Jika tolak: pelanggan diminta unggah ulang (maks 3 kali). | `MENUNGGU_PEMBAYARAN` atau `DOKUMEN_DITOLAK` | <= 2 jam pada jam layanan |
| 8 | Wisatawan | Membuka tautan bayar, membayar sewa + deposit via QRIS/VA/dompet digital | Kunci diperpanjang sampai tagihan kedaluwarsa | `MENUNGGU_PEMBAYARAN` | 60 menit sejak persetujuan. Pengingat di menit ke-30. |
| 9 | Sistem | Menerima webhook pembayaran berhasil | Status berubah, e-voucher dibuat, email terkirim, tugas WhatsApp untuk admin dibuat (T1) | `DIBAYAR` lalu `DIKONFIRMASI` | <= 5 detik sejak webhook |
| 10 | Admin | Mengirim e-voucher dan panduan rute via WhatsApp (template) | Tercatat di outbox | `DIKONFIRMASI` | <= 15 menit |
| 11 | Tenaga lapangan | Bertemu penyewa di titik temu, mencocokkan e-voucher, mengisi checklist, mengambil minimal 6 foto, meminta tanda tangan | Serah terima tersimpan, hak kendaraan berpindah | `BERJALAN` | Pada jendela ambil (jam ambil +/- 2 jam) |
| 12 | Wisatawan | Selama sewa: melapor kendala, atau meminta perpanjang lewat admin (T1) | Tiket dibuat, eskalasi ke admin atau nomor darurat | `BERJALAN` | Respons admin <= 15 menit |
| 13 | Tenaga lapangan | Menerima kendaraan, memeriksa ulang, mengisi checklist dan foto akhir | Kasus dibuka bila ada kerusakan/keterlambatan. Deposit dihitung. | `SELESAI` | Toleransi telat 60 menit |
| 14 | Sistem | Mengembalikan deposit sisa via gateway | Permintaan refund ke gateway | `SELESAI` | Diajukan <= 3 hari kerja |
| 15 | Wisatawan | Mengisi rating (T2) | Rating masuk moderasi. Rating <= 3 ditindaklanjuti. | `SELESAI` | Tautan berlaku 14 hari |
| 16 | Staf keuangan | Rekonsiliasi bulanan, transfer bagian mitra, sopir, referral | Periode ditutup | n/a | Paling lambat tanggal 10 bulan berikutnya `[U]` |

**Alur alternatif**

- **Pembatalan (J3):** pelanggan membatalkan lewat akun atau WhatsApp, sistem menerapkan kebijakan refund BR-13 (F6).
- **Mitra (J4):** kendaraan didata, diperiksa, difoto, perjanjian bagi hasil ditandatangani, kendaraan masuk katalog (F5, panel admin).
- **Rujukan (J2):** penginapan membagikan tautan atau QR berisi kode, atribusi disimpan di sesi (F8, atribusi manual admin di T1).

---

## 3. Kebutuhan Fungsional (Spesifikasi Fitur)

Ringkasan fitur dan pemetaan ke sumber:

| Fitur | Nama | FR/BR sumber | Tahap |
|---|---|---|---|
| F1 | Katalog, ketersediaan, kalkulator biaya | FR-01 s.d. 04, FR-14, FR-20 | T1 |
| F2 | Pemesanan, unggah identitas, verifikasi admin | FR-05, 06, 18 | T1 |
| F3 | Pembayaran dan deposit | FR-07 | T1 |
| F4 | E-voucher dan notifikasi | FR-08, 16 | T1 (semi-otomatis), T2 (otomatis) |
| F5 | Panel admin, serah terima, pengembalian, kasus | FR-17, 18 | T1 |
| F6 | Pembatalan dan refund | FR-21, BR-13 s.d. 18 | T1 |
| F7 | Perpanjang sewa | FR-13 | T1 (lewat admin), T2 (mandiri) |
| F8 | Diskon, member, referral | FR-09, 10, 11, BR-03 s.d. 06 | T2 |
| F9 | Rating dan ulasan | FR-12 | T2 |
| F10 | Rekonsiliasi dan bagi hasil | FR-19, BR-07 s.d. 09 | T1 (ekspor), T2 (modul) |
| F11 | Privasi dan persetujuan data identitas | FR-22, NFR-08 s.d. 10 | T1 (persetujuan, masking, log), T2 (hapus otomatis) |

### Batas sistem global

| Parameter | Nilai |
|---|---|
| Durasi sewa per pesanan | 1 sampai 30 hari |
| Jarak maksimum pemesanan ke depan | 180 hari |
| Waktu minimum antara pemesanan dan jam ambil | 12 jam `[U]` |
| Jam ambil dan kembali | 07.00-21.00 WIB, kelipatan 30 menit `[U]` |
| Pesanan aktif pra-bayar per akun | Maksimum 2 (`DRAFT` tidak dihitung) `[U]` |
| Kunci ketersediaan saat `MENUNGGU_VERIFIKASI` | 12 jam sejak submit `[U]` |
| Kunci ketersediaan saat `MENUNGGU_PEMBAYARAN` | 60 menit sejak persetujuan dokumen `[U]` |
| TTL `DRAFT` | 24 jam |
| TTL quote | 15 menit |
| Batas unggah dokumen | Maksimum 3 kali per jenis dokumen per pesanan |
| Format `Idempotency-Key` | UUID v4, wajib pada semua `POST` yang mengubah pesanan atau pembayaran |

**Batas rate limit** (respons `429 RATE_LIMITED` dengan header `Retry-After`):

| Endpoint | Batas | Kunci |
|---|---|---|
| `GET` publik (katalog, ketersediaan) | 120 permintaan/menit | IP |
| `POST /quotes` | 30/menit | IP |
| `POST /auth/login` | 5 gagal per 15 menit, kunci akun 15 menit | email + IP |
| `POST /auth/register` | 5/jam | IP |
| `POST /bookings` | 10/jam | pelanggan |
| `POST /bookings/{id}/documents` | 10 file/jam | pelanggan |
| `POST /bookings/{id}/submit` | 5/jam | pelanggan |
| `POST /bookings/{id}/cancel` | 5/jam | pelanggan |
| Validasi kode promo | 10/menit | pelanggan |
| API admin | 600/menit | staf |
| Webhook pembayaran | 300/menit, hanya IP gateway | IP |

---

### F1. Katalog, ketersediaan, dan kalkulator biaya (T1)

**Deskripsi.** Halaman publik berisi 9 kendaraan (6 motor matic 110-125 cc, 3 MPV 7 penumpang) dengan foto, spesifikasi, tarif per hari, dan label ketersediaan per rentang tanggal. Kalkulator menghitung total memakai aturan BR-01 dan BR-02. Halaman dirender di server agar terindeks Google (NFR-03), memiliki `sitemap.xml`, tag `canonical`, dan data terstruktur schema.org.

**User story dan Acceptance Criteria**

- **US-1.1** Sebagai wisatawan, saya melihat katalog dengan tarif dan ketersediaan agar bisa memilih tanpa bertanya ke siapa pun.
  - **AC-1.1.a** **Given** ada 9 kendaraan berstatus `ACTIVE`, **When** saya membuka `/kendaraan` tanpa filter, **Then** 9 kartu tampil, masing-masing dengan nama, minimal 3 foto, spesifikasi, tarif per hari, dan label "Tersedia" atau "Terisi" untuk rentang bawaan (besok, 1 hari).
  - **AC-1.1.b** **Given** kendaraan A punya blok aktif pada 2026-12-25, **When** saya memfilter 2026-12-24 s.d. 2026-12-27, **Then** A berlabel "Tidak tersedia", tombol pilih nonaktif, dan sistem menampilkan paling banyak 3 kendaraan sejenis yang tersedia.
- **US-1.2** Sebagai wisatawan, saya melihat total biaya otomatis agar tahu harga akhir sebelum mengisi data.
  - **AC-1.2.a** **Given** MPV skema dengan sopir (Rp400.000 + Rp250.000 per hari), **When** saya memilih 2026-12-24 s.d. 2026-12-27 (3 hari), **Then** total Rp1.950.000 dengan rincian kendaraan Rp1.200.000 dan sopir Rp750.000.
  - **AC-1.2.b** **Given** tanggal kembali sama dengan atau sebelum tanggal pinjam, **When** saya melanjutkan, **Then** tombol lanjut nonaktif dan pesan "Tanggal kembali harus setelah tanggal pinjam" tampil.
  - **AC-1.2.c** **Given** quote berumur lebih dari 15 menit, **When** saya membuat pesanan, **Then** server menolak dengan `409 QUOTE_EXPIRED` dan menyertakan quote baru.

**Validasi input dan batas**

| Field | Aturan |
|---|---|
| `start_date`, `end_date` | Format `YYYY-MM-DD`. `end_date` > `start_date`. Durasi 1-30 hari. `start_date` paling jauh 180 hari ke depan. |
| `pickup_time` | `HH:MM`, 07:00-21:00, menit `00` atau `30`. Waktu ambil minimal 12 jam dari sekarang. |
| `scheme` | `LEPAS_KUNCI` atau `DENGAN_SOPIR`. `DENGAN_SOPIR` hanya untuk tipe `MPV` `[U]`. |
| `vehicle_type` | `MOTOR` atau `MPV` |
| Rentang tarif | Jika rentang sewa melintasi dua periode tarif, tiap hari memakai tarif periodenya `[U]` |

**Kegagalan dan edge case**

- **Jaringan putus saat memuat ketersediaan:** klien mencoba ulang 3 kali (jeda 1, 2, 4 detik), lalu menampilkan "Koneksi terputus. Coba lagi" dengan tombol muat ulang. Input tanggal tidak hilang.
- **Query ketersediaan lebih dari 3 detik:** server membatalkan query dan membalas `503 SERVICE_UNAVAILABLE` dengan `Retry-After: 5`.
- **Tarif berubah antara quote dan pembuatan pesanan:** server membandingkan snapshot harga di `quote_token`. Jika berbeda, balas `409 PRICE_CHANGED` dengan quote baru. Pelanggan harus menyetujui total baru.
- **Dua pelanggan melihat kendaraan yang sama tersedia:** ketersediaan hanya dikunci saat submit (F2). Pelanggan kedua menerima `409 VEHICLE_UNAVAILABLE`.
- **Kendaraan masuk status `MAINTENANCE`:** blok `MAINTENANCE` dibuat di `availability_blocks`. Pesanan yang sudah dikonfirmasi pada rentang itu ditandai dan admin diberi tugas penggantian atau refund penuh (BR-13).

---

### F2. Pemesanan, unggah identitas, dan verifikasi admin (T1)

**Deskripsi.** Wizard 5 langkah membuat pesanan berstatus `DRAFT`, menerima KTP (dan SIM untuk lepas kunci), lalu mengirimkannya ke antrean verifikasi. Verifikasi mendahului pembayaran (keputusan v0.2). Kendaraan dikunci pada saat submit.

**User story dan Acceptance Criteria**

- **US-2.1** Sebagai wisatawan, saya mengirim pesanan beserta dokumen agar kendaraan dikunci untuk saya.
  - **AC-2.1.a** **Given** quote valid, email terverifikasi, KTP terunggah, (SIM terunggah bila `LEPAS_KUNCI`), dan kendaraan tersedia, **When** saya menekan "Kirim pesanan", **Then** status menjadi `MENUNGGU_VERIFIKASI`, blok `HOLD` dibuat dengan `expires_at` = sekarang + 12 jam, dan admin menerima notifikasi.
  - **AC-2.1.b** **Given** kendaraan sudah dikunci pelanggan lain, **When** saya submit, **Then** respons `409 VEHICLE_UNAVAILABLE`, status tetap `DRAFT`, dan 3 alternatif sejenis ditampilkan.
  - **AC-2.1.c** **Given** saya menekan tombol kirim dua kali dengan `Idempotency-Key` sama, **When** permintaan kedua tiba, **Then** respons identik dengan yang pertama dan hanya satu blok `HOLD` ada.
  - **AC-2.1.d** **Given** saya sudah punya pesanan aktif pra-bayar pada kendaraan dan rentang yang sama, **When** saya submit pesanan lain dengan `Idempotency-Key` berbeda, **Then** respons `409 DUPLICATE_ACTIVE_BOOKING`.
- **US-2.2** Sebagai admin, saya menyetujui atau menolak dokumen dengan alasan baku agar pelanggan tahu apa yang diperbaiki.
  - **AC-2.2.a** **Given** pesanan `MENUNGGU_VERIFIKASI`, **When** saya menyetujui, **Then** status `MENUNGGU_PEMBAYARAN`, tagihan gateway dibuat (sewa + deposit, kedaluwarsa 60 menit), blok `HOLD` diperpanjang sampai kedaluwarsa tagihan, email dan tugas WhatsApp berisi tautan bayar dibuat, dan satu baris `audit_logs` ditulis.
  - **AC-2.2.b** **Given** pesanan `MENUNGGU_VERIFIKASI`, **When** saya menolak dengan `reason_code` `BLUR`, **Then** status `DOKUMEN_DITOLAK` dan pelanggan menerima email berisi alasan dan tautan unggah ulang.
  - **AC-2.2.c** **Given** pelanggan sudah menerima 3 penolakan untuk dokumen yang sama, **When** penolakan ke-3 disimpan, **Then** pesanan menjadi `DIBATALKAN` (tanpa refund karena belum ada pembayaran), blok dilepas, dan pelanggan diarahkan ke WhatsApp admin.
  - **AC-2.2.d** **Given** pesanan berada di `MENUNGGU_VERIFIKASI` lebih dari 120 menit selama jam layanan, **When** pemeriksaan antrean berjalan tiap 5 menit, **Then** alert ALR-09 menyala. Timer berhenti di luar jam layanan dan dilanjutkan pukul 07.00 WIB.

**Validasi input dan batas**

| Field | Aturan |
|---|---|
| `full_name` | 3-100 karakter. Huruf, spasi, titik, apostrof, tanda hubung. Cocok dengan nama di KTP (diperiksa admin). |
| `nik` | Tepat 16 digit numerik |
| `phone` | `+628` diikuti 8-11 digit, total 12-15 karakter |
| `email` | Maksimum 254 karakter, format RFC 5322, unik per akun |
| `password` | 10-128 karakter, disimpan dengan argon2id |
| `birth_date` | Penyewa berusia minimal 18 tahun `[U]`, perlu konfirmasi legal |
| File dokumen | JPEG atau PNG, maksimum 5 MB, sisi terpendek minimal 800 px. Metadata EXIF dibuang di server. Nama file dibuat server. Dipindai antivirus (batas 10 detik). |
| Dokumen wajib | KTP selalu. SIM hanya untuk `LEPAS_KUNCI` (SIM C untuk motor, SIM A untuk MPV, masa berlaku sampai setelah `end_date`) `[U]` |
| `reason_code` penolakan | `BLUR`, `EXPIRED_SIM`, `NAME_MISMATCH`, `WRONG_SIM_CLASS`, `INCOMPLETE`, `OTHER` (`OTHER` wajib `note` 5-300 karakter) |

**Kegagalan dan edge case**

- **Unggahan terputus (jaringan):** server menolak permintaan yang `Content-Length` tidak cocok dengan byte diterima dengan `400 UPLOAD_INCOMPLETE`. Klien mencoba ulang 3 kali. Draft dan file yang sudah sukses tersimpan di server 24 jam, jadi pelanggan melanjutkan dari file yang belum terunggah.
- **Timeout unggah (lebih dari 30 detik):** `408 UPLOAD_TIMEOUT`. UI menampilkan "Foto belum tersimpan. Coba lagi" dan menyarankan koneksi lain.
- **File bukan gambar, terlalu besar, atau terdeteksi virus:** `415 UNSUPPORTED_MEDIA_TYPE`, `413 PAYLOAD_TOO_LARGE`, atau `422 FILE_REJECTED`. File tidak disimpan.
- **Admin tidak memutuskan dalam 12 jam:** job mengubah pesanan menjadi `KEDALUWARSA` (`status_reason = VERIFICATION_TIMEOUT`), melepas blok, dan mengirim email dengan tombol "Ajukan ulang" yang membuat draft baru dengan data yang sama.
- **Nama KTP berbeda dengan nama SIM:** admin menolak dengan `NAME_MISMATCH`.
- **Draft kedaluwarsa (24 jam):** draft dan file yang terkait dihapus oleh job harian pukul 02.00 WIB.
- **Pengguna mengganti kendaraan atau tanggal setelah unggah:** dokumen tetap melekat pada pesanan. Pesanan baru dibuat bila kendaraan berubah, dan dokumen disalin hanya dengan persetujuan ulang.

---

### F3. Pembayaran dan deposit (T1)

**Deskripsi.** Setelah dokumen valid, sistem membuat satu tagihan gateway berisi nilai sewa dan deposit refundable (BR-17). Metode: QRIS, virtual account, dompet digital (P 1.3). Penyedia dan daftar bank/dompet mengikuti OI-2. Status pembayaran hanya berubah dari webhook gateway yang tanda tangannya terverifikasi. Sistem tidak menyimpan data kartu atau rekening penyewa.

Nilai deposit awal `[U]` (OI-4): motor Rp300.000, MPV Rp1.000.000. Nilai disimpan di `vehicle_rates.deposit_idr`.

**User story dan Acceptance Criteria**

- **US-3.1** Sebagai wisatawan, saya membayar sewa dan deposit dalam satu tagihan.
  - **AC-3.1.a** **Given** pesanan `MENUNGGU_PEMBAYARAN` dengan sewa Rp1.830.000 dan deposit Rp1.000.000, **When** saya membuka tautan bayar, **Then** halaman menampilkan total Rp2.830.000 dengan dua baris (sewa, deposit) dan hitung mundur 60 menit.
  - **AC-3.1.b** **Given** webhook `payment.paid` valid dengan jumlah Rp2.830.000, **When** diterima, **Then** dalam 5 detik status berubah `DIBAYAR` lalu `DIKONFIRMASI`, blok menjadi `CONFIRMED`, `paid_at` terisi, dan e-voucher dibuat.
  - **AC-3.1.c** **Given** webhook dengan `event_id` yang sudah diproses, **When** diterima lagi, **Then** respons `200` tanpa perubahan data dan baris `webhook_events` bertanda `IGNORED_DUPLICATE`.
  - **AC-3.1.d** **Given** webhook dengan jumlah berbeda dari tagihan, **When** diterima, **Then** pembayaran bertanda `MISMATCH`, pesanan tidak dikonfirmasi, kasus `PAYMENT_MISMATCH` dibuka, dan ALR-05 menyala.
- **US-3.2** Sebagai pelanggan yang telat membayar, saya tidak kehilangan uang.
  - **AC-3.2.a** **Given** tagihan sudah `EXPIRED` dan kendaraan sudah dipesan orang lain, **When** webhook `payment.paid` tiba, **Then** kasus `LATE_PAYMENT` dibuka, refund 100% diajukan dalam 24 jam, dan pelanggan menerima email penjelasan.
  - **AC-3.2.b** **Given** tagihan sudah `EXPIRED` tetapi kendaraan masih bebas, **When** webhook `payment.paid` tiba, **Then** sistem memasang kembali blok dan mengonfirmasi pesanan secara otomatis.

**Validasi dan batas**

| Parameter | Nilai |
|---|---|
| Masa berlaku tagihan | 60 menit `[U]` |
| Jumlah tagihan per pesanan | Maksimum 3 (pembuatan ulang setelah kedaluwarsa) |
| Toleransi timestamp webhook | +/- 5 menit `[U]` |
| Batas waktu pembuatan tagihan ke gateway | 5 detik, 2 percobaan ulang (jeda 1 dan 3 detik) |
| Batas waktu respons webhook | Simpan event lalu balas 2xx, p95 <= 300 ms. Pemrosesan lewat antrean. |

**Kegagalan dan edge case**

- **Gateway timeout saat membuat tagihan:** setelah 3 percobaan, `502 GATEWAY_UNAVAILABLE`. Pesanan tetap `MENUNGGU_PEMBAYARAN`, kunci tidak diperpanjang, UI menampilkan "Buat ulang tagihan". ALR-06 menghitung kegagalan.
- **Webhook hilang:** job sinkronisasi berjalan tiap 5 menit, mengambil status dari API gateway untuk tagihan `PENDING` yang berumur lebih dari 5 menit sampai 10 menit setelah kedaluwarsa.
- **Pelanggan menutup tab setelah bayar:** halaman status memeriksa `GET /bookings/{id}` tiap 5 detik sampai 2 menit, lalu menampilkan "Pembayaran sedang diproses. Konfirmasi dikirim lewat email."
- **Pembayaran ganda (dua tagihan terbayar):** pembayaran kedua bertanda duplikat dan otomatis direfund penuh (`kind = DUPLICATE_PAYMENT`).
- **Pelanggan tidak membayar dalam 30 menit:** pengingat email dikirim sekali. Setelah 60 menit status `KEDALUWARSA`, blok dilepas.
- **Gateway belum disetujui (OI-2):** fitur ini tidak bisa diluncurkan. Jalur cadangan manual belum ditentukan (RSK-03).

---

### F4. E-voucher dan notifikasi (T1 semi-otomatis, T2 otomatis)

**Deskripsi.** Setelah `DIKONFIRMASI`, sistem membuat e-voucher (halaman web dan PDF) berisi kode pesanan, QR bertanda tangan HMAC, kendaraan, tanggal, titik temu, nomor darurat, dan tautan panduan rute. Email dikirim otomatis. Di T1, WhatsApp dikirim admin lewat WhatsApp Business dengan template (tugas muncul di panel). Di T2, WhatsApp API mengirim otomatis.

Kode pesanan: `TTM-YYMMDD-XXXX` (tanggal ambil, 4 karakter base32 Crockford, unik).

**Template notifikasi (nama tetap)**

| Template | Dikirim saat | Saluran T1 | Saluran T2 |
|---|---|---|---|
| `doc_rejected` | Dokumen ditolak | Email otomatis | Email + WhatsApp |
| `payment_link` | Dokumen disetujui | Email otomatis + tugas WhatsApp | Email + WhatsApp |
| `payment_reminder` | 30 menit sebelum tagihan kedaluwarsa | Email | Email + WhatsApp |
| `booking_confirmed` | `DIKONFIRMASI` | Email + tugas WhatsApp | Email + WhatsApp |
| `pickup_reminder` | H-1 pukul 18.00 WIB | Tugas WhatsApp | WhatsApp |
| `return_reminder` | 3 jam sebelum jam kembali | Tugas WhatsApp | WhatsApp |
| `rating_request` | `SELESAI` | Email | Email + WhatsApp |
| `refund_processed` | Refund diajukan | Email | Email + WhatsApp |

**User story dan Acceptance Criteria**

- **US-4.1** Sebagai wisatawan, saya menerima bukti pemesanan yang bisa ditunjukkan ke tenaga lapangan.
  - **AC-4.1.a** **Given** pesanan menjadi `DIKONFIRMASI`, **When** 60 detik berlalu, **Then** halaman `/voucher/{token}` dapat dibuka, PDF berukuran <= 200 KB tersedia, dan email terkirim.
  - **AC-4.1.b** **Given** fase T1, **When** pesanan `DIKONFIRMASI`, **Then** satu tugas "Kirim WhatsApp booking_confirmed" muncul di panel admin dengan teks siap salin dan tautan `wa.me`.
  - **AC-4.1.c** **Given** fase T2 dan WhatsApp API gagal mengirim, **When** percobaan ke-3 gagal (jeda 1, 5, 15 menit), **Then** pesan dialihkan ke email dan tugas manual untuk admin dibuat.

**Validasi dan batas.** Token voucher 128 bit acak, berlaku sampai `SELESAI` + 30 hari. Satu pesanan menghasilkan maksimum 1 e-voucher aktif, e-voucher revisi (perpanjang) menggantikan yang lama. Pengiriman ulang dibatasi 3 kali per jam per pesanan.

**Kegagalan dan edge case**

- **Email memantul (bounce):** tugas "Hubungi lewat WhatsApp" dibuat untuk admin, status `MANUAL_TASK` di `notification_outbox`.
- **Nomor WhatsApp tidak aktif:** admin menandai nomor tidak valid dan menghubungi lewat email. Pelanggan diminta memperbarui nomor di akun.
- **Antrean WhatsApp T1 menumpuk (> 15 menit):** ALR-10 menyala.

---

### F5. Panel admin, serah terima, pengembalian, dan kasus (T1)

**Deskripsi.** Aplikasi web terpisah (`/admin`) untuk peran `ADMIN_OPS`, `FIELD_STAFF`, `FINANCE`, `SUPER_ADMIN` (matriks hak akses di bagian 5.2). Fungsi: antrean verifikasi, daftar pesanan per status, inventaris dan ketersediaan (termasuk blok `MAINTENANCE` dan perubahan tarif), penugasan tenaga lapangan, formulir serah terima dan pengembalian dengan foto, pengelolaan kasus, tugas notifikasi, ekspor rekap (F10), moderasi (F9).

**User story dan Acceptance Criteria**

- **US-5.1** Sebagai tenaga lapangan, saya mencatat serah terima agar kondisi awal terdokumentasi.
  - **AC-5.1.a** **Given** pesanan `DIKONFIRMASI` dan waktu sekarang dalam jendela ambil (jam ambil +/- 2 jam), **When** saya memindai QR e-voucher, **Then** sistem menampilkan data pesanan dan formulir checklist (mesin, rem, ban, lampu, surat, perlengkapan, kebersihan, level BBM 0-8, odometer).
  - **AC-5.1.b** **Given** formulir terisi lengkap dengan minimal 6 foto (depan, belakang, kiri, kanan, dashboard/odometer, satu foto bebas) dan tanda tangan penyewa, **When** saya menyimpan, **Then** status `BERJALAN`, baris `handovers` (`kind = PICKUP`) tersimpan, dan setiap foto memiliki `sha256` dan `taken_at`.
  - **AC-5.1.c** **Given** QR milik pesanan yang sudah `BERJALAN` atau berstatus selain `DIKONFIRMASI`, **When** dipindai, **Then** `409 INVALID_STATE` dan tidak ada perubahan.
  - **AC-5.1.d** **Given** nama pada KTP penyewa dan orang yang hadir berbeda (dinilai petugas), **When** petugas menandai "Identitas tidak cocok", **Then** serah terima diblokir dan kasus `COMPLAINT` severity `HIGH` dibuka untuk admin.
- **US-5.2** Sebagai tenaga lapangan, saya mencatat pengembalian dan kerusakan.
  - **AC-5.2.a** **Given** pesanan `BERJALAN`, **When** saya menyimpan formulir pengembalian dengan minimal 6 foto, **Then** status `SELESAI`, `completed_at` terisi, tingkat member dihitung ulang (T2), dan deposit diproses (BR-17).
  - **AC-5.2.b** **Given** ada selisih kondisi (foto awal vs akhir) yang ditandai petugas, **When** saya menyimpan, **Then** kasus `DAMAGE` dibuka, status deposit `HELD` sampai kasus diputus, dan admin menerima tugas.
  - **AC-5.2.c** **Given** waktu pengembalian melewati `end_at` + 60 menit tanpa pencatatan pengembalian, **When** job berjalan tiap 5 menit, **Then** kasus `LATE_RETURN` dibuka otomatis dan tugas WhatsApp "hubungi penyewa" dibuat.
- **US-5.3** Sebagai admin, saya memutus potongan deposit dengan jejak audit.
  - **AC-5.3.a** **Given** kasus `DAMAGE` terbuka, **When** saya mengisi potongan <= 50% deposit, **Then** potongan disimpan, `audit_logs` mencatat sebelum dan sesudah, sisa deposit diajukan refund.
  - **AC-5.3.b** **Given** potongan lebih dari 50% deposit, **When** saya menyimpan, **Then** keputusan menunggu persetujuan `SUPER_ADMIN` `[U]`.

**Validasi dan batas**

| Field | Aturan |
|---|---|
| Foto serah terima | JPEG/PNG, <= 5 MB, dikompresi ke sisi terpanjang <= 1600 px di klien. Minimal 6 dan maksimum 20 per serah terima. |
| `odometer_km` | Integer 0-999999 |
| `fuel_level` | Integer 0-8 (per delapan) |
| `checklist` | Semua 7 butir harus bernilai `OK`, `NOT_OK`, atau `NA`. `NOT_OK` wajib `note` 5-300 karakter. |
| Tanda tangan | Gambar PNG <= 200 KB |
| Catatan kasus | Maksimum 2.000 karakter |

**Kegagalan dan edge case**

- **Jaringan putus di lokasi serah terima:** panel (web responsif) menyimpan formulir dan foto di penyimpanan peramban dan mengirim ulang otomatis tiap 30 detik sampai berhasil (maksimum 24 jam, maksimum 20 foto). Catatan ditandai `offline_captured = true` dan memakai waktu perangkat. Ini bukan mode offline penuh `[U]`. Serah terima tidak sah sampai tersinkron, namun fisiknya boleh dilanjutkan oleh petugas.
- **Dua petugas menyimpan formulir yang sama:** `UNIQUE (booking_id, kind)` menolak yang kedua dengan `409 ALREADY_RECORDED`.
- **Foto gagal terunggah sebagian:** formulir tidak tersimpan sebagai selesai sampai seluruh foto minimal tercapai.
- **Penyewa menolak tanda tangan:** serah terima tidak dapat diselesaikan. Petugas membuat kasus `COMPLAINT` dan admin memutuskan batal (BR-13 pembatalan oleh usaha tidak berlaku, penyewa dianggap no-show).
- **Penyewa tidak datang sampai ambil + 120 menit:** admin menandai `NO_SHOW`, pesanan `DIBATALKAN` dengan refund sesuai F6 (0%), deposit dikembalikan penuh, blok dilepas.

---

### F6. Pembatalan dan refund (T1)

**Deskripsi.** Pelanggan mengajukan pembatalan lewat akun atau WhatsApp. Persentase refund bergantung pada selisih waktu sampai jam ambil. Refund selalu ke metode bayar asal lewat gateway (BR-13). Nilai di bawah adalah default `[U]` dan harus disetujui sebelum Gate 0 (OI-4). Nilai disimpan di konfigurasi, bukan di kode.

| Kondisi | Refund nilai sewa | Refund deposit |
|---|---|---|
| Dibatalkan >= 48 jam sebelum jam ambil | 100% | 100% |
| Dibatalkan 24 jam sampai kurang dari 48 jam sebelum jam ambil | 50% | 100% |
| Dibatalkan kurang dari 24 jam sebelum jam ambil | 0% | 100% |
| No-show (tidak hadir sampai jam ambil + 120 menit) | 0% | 100% |
| Dibatalkan oleh usaha (kendaraan tidak tersedia, perawatan, force majeure) | 100% | 100% |
| Pembatalan sebelum pembayaran (status sebelum `DIBAYAR`) | n/a, tidak ada refund | n/a |

Biaya gateway atas refund ditanggung usaha `[U]`.

**User story dan Acceptance Criteria**

- **US-6.1** Sebagai pelanggan, saya membatalkan pesanan dan menerima refund sesuai kebijakan.
  - **AC-6.1.a** **Given** pesanan `DIKONFIRMASI` dengan jam ambil 2026-12-24 09:00 WIB, **When** saya membatalkan pada 2026-12-21 08:00 WIB (73 jam sebelumnya), **Then** status `DIBATALKAN`, refund sewa 100% dan deposit 100% diajukan ke gateway dalam 24 jam, blok dilepas, status akhir `DIREFUND` setelah gateway mengonfirmasi.
  - **AC-6.1.b** **Given** pembatalan pada 36 jam sebelum jam ambil dengan sewa Rp1.830.000, **When** saya membatalkan, **Then** refund sewa Rp915.000 dan refund deposit Rp1.000.000, total Rp1.915.000, dan rincian ditampilkan sebelum saya mengonfirmasi.
  - **AC-6.1.c** **Given** pesanan sudah `DIBATALKAN`, **When** permintaan batal dikirim lagi dengan `Idempotency-Key` baru, **Then** respons `200` dengan status yang ada (tidak ada refund kedua).
  - **AC-6.1.d** **Given** pesanan `MENUNGGU_PEMBAYARAN`, **When** saya membatalkan, **Then** tagihan gateway dibatalkan, status `DIBATALKAN`, blok dilepas, tidak ada refund.
  - **AC-6.1.e** **Given** pesanan `BERJALAN`, **When** saya mengajukan pembatalan, **Then** `409 INVALID_STATE` dan pelanggan diarahkan ke admin (pengembalian dini diproses sebagai pengembalian biasa tanpa refund sewa).
- **US-6.2** Sebagai admin, saya memutus pengecualian di luar batas refund.
  - **AC-6.2.a** **Given** permintaan batal di luar batas dengan alasan tertulis, **When** admin menetapkan persentase 0-100, **Then** keputusan dan alasan tercatat di `audit_logs` dan refund diajukan.

**Validasi dan batas.** `reason` opsional, 0-500 karakter. Pembatalan hanya dari status `DIKONFIRMASI`, `MENUNGGU_PEMBAYARAN`, `MENUNGGU_VERIFIKASI`, `DOKUMEN_DITOLAK`, `DRAFT`.

**Kegagalan dan edge case**

- **Refund gagal di gateway (dompet digital ditutup, VA kedaluwarsa):** status `refunds` menjadi `FAILED`, kasus dibuka, admin meminta nomor rekening pelanggan lewat WhatsApp dan transfer manual oleh keuangan (status `MANUAL`).
- **Gateway timeout saat meminta refund:** percobaan ulang 3 kali (1, 5, 15 menit). Setelah itu kasus dibuka. Idempotency key gateway dipakai agar tidak refund ganda.
- **Pembatalan dan webhook pembayaran tiba bersamaan:** transisi status memakai `bookings.version` (optimistic lock). Transaksi yang kalah mengulang dan membaca status terbaru. Jika pembayaran tiba setelah batal, perlakuan sama seperti AC-3.2.a.
- **Pembatalan oleh usaha saat pelanggan sudah di lokasi:** admin menawarkan kendaraan pengganti. Jika ditolak, refund 100% dan kasus `COMPLAINT` ditutup dengan catatan.

---

### F7. Perpanjang sewa (T1 lewat admin, T2 mandiri)

**Deskripsi.** Penyewa dengan pesanan `BERJALAN` menambah 1 sampai 7 hari. T1: penyewa menghubungi admin lewat WhatsApp, admin membuat permintaan perpanjangan di panel, sistem membuat tagihan tambahan. T2: tombol "Perpanjang" di akun.

Tagihan tambahan = total sewa baru (BR-01 sampai BR-06 dihitung ulang atas total durasi) dikurangi total sewa yang sudah dibayar. Jika hasilnya negatif, tagihan = 0. Deposit tidak berubah.

**User story dan Acceptance Criteria**

- **US-7.1** Sebagai penyewa, saya memperpanjang sewa selama kendaraan masih tersedia.
  - **AC-7.1.a** **Given** pesanan `BERJALAN` dengan `end_date` 2026-12-27, kendaraan bebas sampai 2026-12-29, dan sisa waktu sampai `end_at` lebih dari 2 jam, **When** saya meminta tambahan 2 hari, **Then** tagihan tambahan dibuat (kedaluwarsa 60 menit) dan blok `CONFIRMED` diperpanjang sementara sebagai `HOLD`.
  - **AC-7.1.b** **Given** tagihan tambahan dibayar, **When** webhook `payment.paid` tiba, **Then** `end_date` dan `end_at` diperbarui, blok `CONFIRMED` mencakup rentang baru, e-voucher revisi dikirim.
  - **AC-7.1.c** **Given** kendaraan sudah dipesan orang lain pada hari tambahan, **When** saya meminta perpanjangan, **Then** `409 EXTENSION_UNAVAILABLE`, UI menawarkan kendaraan sejenis (jika ada) atau kontak admin.
  - **AC-7.1.d** **Given** total durasi setelah perpanjangan melebihi 30 hari, **When** saya meminta, **Then** `422 VALIDATION_FAILED` dengan `details[].field = extra_days`.

**Validasi dan batas.** `extra_days` integer 1-7. Permintaan harus dibuat minimal 2 jam sebelum `end_at` `[U]`. Setelah itu penyewa menghubungi admin, dan waktu setelah `end_at` dihitung sebagai keterlambatan (BR-14).

**Kegagalan dan edge case**

- **Tagihan tambahan kedaluwarsa:** tidak ada perubahan pada pesanan, blok `HOLD` dilepas. Pelanggan diberi tahu lewat email.
- **Pembayaran tambahan masuk setelah kendaraan diambil orang lain:** refund penuh otomatis dan kasus `LATE_PAYMENT`.
- **Perpanjangan bersamaan dengan pengembalian oleh petugas:** transisi `SELESAI` lebih dulu menolak perpanjangan (`409 INVALID_STATE`).
- **Dua permintaan perpanjangan bersamaan:** hanya satu tagihan perpanjangan `PENDING` per pesanan. Permintaan kedua menerima `409 EXTENSION_IN_PROGRESS`.

---

### F8. Diskon, member, dan referral (T2)

**Deskripsi.** Mesin harga deterministik menerapkan BR-03 sampai BR-06. Aturan: diskon hanya atas tarif kendaraan (bukan sopir), tidak digabung, satu diskon terbesar yang dipilih, ditanggung komisi usaha.

| Diskon | Syarat | Nilai |
|---|---|---|
| Member Silver | 1 transaksi `SELESAI` | 5% |
| Member Gold | 3 transaksi `SELESAI` atau >= 7 hari-sewa kumulatif | 10% + prioritas konfirmasi musim liburan |
| Pengguna baru | Sewa pertama, minimal 2 hari, sekali per pelanggan | 10% |
| Referral (penerima) | Memakai kode referral pelanggan lain | 10% |
| Referral (pemberi) | Sewa berikutnya setelah sewa temannya `SELESAI` | 5% |
| Musim sepi | Sewa lebih dari 3 hari pada periode musim sepi yang dikonfigurasi admin | 10% |
| Paket mingguan | Per kelipatan 7 hari penuh `[U]` | 7 hari dibayar 6 hari |

**Vektor uji harga (wajib lulus sebagai unit test)**

| # | Kasus | Hitungan | Total sewa |
|---|---|---|---|
| 1 | Motor 3 hari, tanpa kode, tanpa member | 3 x 100.000 | Rp300.000 |
| 2 | Motor 3 hari, Silver | 300.000 - 5% (15.000) | Rp285.000 |
| 3 | Motor 3 hari, Gold | 300.000 - 10% (30.000) | Rp270.000 |
| 4 | Motor 2 hari, kode pengguna baru | 200.000 - 10% (20.000) | Rp180.000 |
| 5 | MPV dengan sopir 3 hari, kode pengguna baru | 1.200.000 + 750.000 - 120.000 | Rp1.830.000 |
| 6 | Motor 7 hari, Gold, musim sepi | Diskon pilihan: paket mingguan 100.000 (lebih besar dari 10% x 700.000 = 70.000). 700.000 - 100.000 | Rp600.000 |
| 7 | MPV dengan sopir 7 hari, paket mingguan | 2.800.000 + 1.750.000 - 400.000 (sopir tidak didiskon) | Rp4.150.000 |
| 8 | Motor 1 hari, kode pengguna baru | Syarat minimal 2 hari tidak terpenuhi | Rp100.000, `PROMO_NOT_ELIGIBLE` |

**Atribusi referral.** Kode dari tautan atau QR disimpan di sesi dan cookie 30 hari `[U]`. Kode yang diketik manual menggantikan kode dari tautan. Satu pesanan hanya memiliki satu kode referral. Di T1, atribusi dicatat manual oleh admin pada pesanan (FR-11).

**User story dan Acceptance Criteria**

- **US-8.1** Sebagai pelanggan, saya melihat satu diskon terbaik diterapkan otomatis.
  - **AC-8.1.a** **Given** saya Silver dan memasukkan kode pengguna baru (tidak berlaku karena sudah punya transaksi), **When** kalkulator berjalan, **Then** diskon Silver 5% diterapkan dan kode ditolak dengan `PROMO_NOT_ELIGIBLE`.
  - **AC-8.1.b** **Given** dua diskon berlaku (Gold 10% dan musim sepi 10%) dengan nilai sama, **When** dihitung, **Then** satu diskon diterapkan dengan prioritas: paket mingguan, referral/pengguna baru, Gold, Silver, musim sepi.
- **US-8.2** Sebagai pemberi kode referral, saya memperoleh diskon 5% setelah teman saya selesai menyewa.
  - **AC-8.2.a** **Given** teman memakai kode saya dan pesanannya `SELESAI`, **When** saya membuat pesanan berikutnya, **Then** diskon 5% tersedia sebagai hadiah dengan masa berlaku 90 hari `[U]`, maksimum satu hadiah aktif.
  - **AC-8.2.b** **Given** pemilik kode dan pemesan adalah akun yang sama atau memakai nomor WhatsApp yang sama, **When** kode dipakai, **Then** ditolak dengan `REFERRAL_SELF_USE`.
- **US-8.3** Sebagai penginapan perujuk, pesanan ber-kode saya tercatat untuk imbalan 10% dari komisi usaha (BR-09).
  - **AC-8.3.a** **Given** pesanan ber-kode partner menjadi `SELESAI`, **When** rekonsiliasi bulanan berjalan, **Then** satu baris `payout_items` (`line_kind = REFERRAL_REWARD`) dibuat.

**Validasi dan batas.** Kode: 4-12 karakter huruf besar dan angka. Promo pengguna baru dilepas kembali jika pesanan berakhir `KEDALUWARSA` atau `DIBATALKAN` sebelum `BERJALAN`. Kode tidak dapat dipakai pada perpanjangan kecuali sudah berlaku di pesanan awal.

**Kegagalan dan edge case**

- **Kode dipakai bersamaan oleh dua pesanan (pengguna baru):** `UNIQUE (customer_id, promo_type)` di `promo_redemptions` memastikan satu yang berhasil. Pesanan kedua menerima `409 PROMO_ALREADY_USED`.
- **Aturan diskon berubah antara quote dan submit:** `409 PRICE_CHANGED` (lihat F1).
- **Tingkat member dihitung saat `SELESAI`:** perubahan hanya berlaku pada pesanan berikutnya, tidak berlaku surut.

---

### F9. Rating dan ulasan (T2)

**Deskripsi.** Setelah `SELESAI`, pelanggan menerima tautan untuk menilai kendaraan, layanan, dan sopir (hanya untuk `DENGAN_SOPIR`) dengan skor 1 sampai 5. Ulasan teks dimoderasi admin sebelum tampil.

**User story dan Acceptance Criteria**

- **US-9.1** Sebagai penyewa, saya menilai perjalanan saya.
  - **AC-9.1.a** **Given** pesanan `SELESAI` kurang dari 14 hari lalu dan belum dinilai, **When** saya mengirim skor kendaraan 5, layanan 4, sopir 5 dan komentar 120 karakter, **Then** satu baris `ratings` tersimpan dengan `moderation_status = PENDING`.
  - **AC-9.1.b** **Given** rating sudah ada, **When** saya mengirim lagi, **Then** `409 ALREADY_RATED`.
  - **AC-9.1.c** **Given** salah satu skor <= 3, **When** rating tersimpan, **Then** kasus `LOW_RATING` dibuka dengan `due_at` = sekarang + 24 jam, dan ALR-11 menyala bila lewat batas.
- **US-9.2** Sebagai admin, saya memoderasi ulasan.
  - **AC-9.2.a** **Given** ulasan `PENDING`, **When** saya menyetujui, **Then** ulasan tampil di halaman kendaraan. Bila disembunyikan, alasan dicatat.

**Validasi dan batas.** Skor integer 1-5. `comment` 0-1000 karakter, HTML dibersihkan. Tautan berlaku 14 hari. Moderasi diselesaikan <= 48 jam `[U]`. Rata-rata rating hanya dihitung dari ulasan `APPROVED` dan skor yang masuk (skor tanpa komentar langsung dihitung).

**Kegagalan dan edge case.** Pengiriman ganda (klik dua kali) idempoten lewat `UNIQUE (booking_id)`. Tautan kedaluwarsa menampilkan "Masa penilaian berakhir". Jaringan putus saat kirim: klien menyimpan isian di penyimpanan peramban dan mencoba lagi.

---

### F10. Rekonsiliasi dan bagi hasil (T1 ekspor spreadsheet, T2 modul)

**Deskripsi.** Rekap bulanan per pesanan berstatus `SELESAI` pada periode berjalan: bagian mitra, upah sopir, imbalan referral, komisi eksternal, komisi usaha bersih, dan rekonsiliasi terhadap laporan settlement gateway. Porsi bagi hasil adalah parameter (`revenue_share_params`), nilai awal mitra 30% dan usaha 70% (BR-07).

**Rumus per pesanan**

| Komponen | Rumus |
|---|---|
| Tarif normal kendaraan (A) | Jumlah hari x tarif harian kendaraan, sebelum diskon |
| Bagian mitra | `partner_share_pct` x A |
| Upah sopir | Jumlah hari x Rp250.000, diteruskan penuh |
| Komisi usaha kotor | `(100% - partner_share_pct)` x A |
| Komisi usaha setelah diskon (B) | Komisi usaha kotor - diskon |
| Imbalan referral partner | `referral_reward_pct` (10%) x B, hanya pesanan ber-kode partner |
| Biaya gateway | Biaya aktual dari laporan settlement, dialokasikan pro rata ke nilai sewa. 2% hanya untuk proyeksi. |
| Komisi usaha bersih | B - imbalan referral - biaya gateway |
| Komisi layanan eksternal | `external_commission_pct` (10%) x nilai layanan eksternal |

Deposit bukan pendapatan dan tidak masuk rumus. Potongan deposit yang diputus kasus dicatat sebagai pendapatan lain atau ganti rugi mitra sesuai putusan kasus `[TBD, OI-4]`.

**Contoh (pesanan MPV dengan sopir 3 hari, kode pengguna baru, total sewa Rp1.830.000, porsi 30/70, gateway 2%)**

| Baris | Nilai |
|---|---|
| A (3 x 400.000) | Rp1.200.000 |
| Bagian mitra 30% | Rp360.000 |
| Upah sopir (3 x 250.000) | Rp750.000 |
| Komisi usaha kotor 70% | Rp840.000 |
| Diskon pengguna baru | Rp120.000 |
| B | Rp720.000 |
| Biaya gateway 2% x 1.830.000 | Rp36.600 |
| Komisi usaha bersih | Rp683.400 |

Cek: 360.000 + 750.000 + 683.400 + 36.600 = 1.830.000.

**User story dan Acceptance Criteria**

- **US-10.1** Sebagai staf keuangan, saya menutup periode bulanan dengan angka yang cocok dengan gateway.
  - **AC-10.1.a** **Given** periode `2027-01` berstatus `OPEN`, **When** saya menjalankan rekonsiliasi, **Then** sistem menghasilkan CSV per penerima dan daftar pesanan yang tidak cocok dengan settlement (jumlah atau tanggal).
  - **AC-10.1.b** **Given** tidak ada selisih terbuka, **When** saya menutup periode, **Then** status `CLOSED`, baris `payout_items` terkunci (tidak dapat diubah), dan `audit_logs` mencatat penutup.
  - **AC-10.1.c** **Given** refund terjadi setelah periode `CLOSED`, **When** periode berikutnya dihitung, **Then** baris penyesuaian bernilai negatif (`line_kind = ADJUSTMENT`) dibuat.
- **US-10.2** Sebagai mitra, saya menerima rekap yang bisa saya cek.
  - **AC-10.2.a** **Given** periode ditutup, **When** keuangan mengekspor, **Then** setiap mitra memperoleh lembar berisi kode pesanan, tanggal, kendaraan, hari, tarif normal, persentase, dan jumlah.

**Validasi dan batas.** Pembayaran ke mitra dan sopir paling lambat tanggal 10 bulan berikutnya `[U]`. Perubahan `revenue_share_params` hanya dengan menambah baris baru dengan `effective_from` (tidak boleh mengubah baris lama). Parameter yang berlaku adalah yang berlaku pada `paid_at` pesanan dan disimpan di `bookings.share_param_id`. Pesanan dengan kasus `OPEN` ditahan (`HELD`) sampai kasus ditutup.

**Kegagalan dan edge case.** Selisih settlement: kasus `PAYMENT_MISMATCH` dan resolusi manual. Dasar imbalan referral (sebelum atau sesudah diskon dan gateway) belum diputuskan, default B di atas `[U]`, OI-12. Penutupan periode dua kali oleh dua staf: tindakan kedua menerima `409 PERIOD_ALREADY_CLOSED`.

---

### F11. Privasi dan persetujuan data identitas (T1 persetujuan, masking, log. T2 penghapusan otomatis)

**Deskripsi.** Data KTP/SIM diperlakukan sebagai data pribadi (UU No. 27 Tahun 2022). Persetujuan eksplisit dicatat sebelum unggah. Data terenkripsi saat disimpan, tidak ditampilkan penuh, dan hanya dapat diakses admin berwenang dengan jejak audit (NFR-08 s.d. 10).

**User story dan Acceptance Criteria**

- **US-11.1** Sebagai wisatawan, saya memberi persetujuan sebelum mengunggah dokumen.
  - **AC-11.1.a** **Given** kotak persetujuan tidak dicentang (bawaan), **When** saya mencoba mengunggah, **Then** tombol unggah nonaktif. Persetujuan yang dicentang menyimpan baris `consents` berisi `policy_version`, waktu, IP, dan user agent.
- **US-11.2** Sebagai admin, saya melihat dokumen hanya bila diperlukan.
  - **AC-11.2.a** **Given** saya `ADMIN_OPS`, **When** saya menekan "Lihat dokumen", **Then** URL bertanda tangan berlaku 5 menit dibuat dan satu baris `audit_logs` (`action = IDENTITY_DOC_VIEWED`) ditulis. NIK di layar tampil sebagai `************1234`.
  - **AC-11.2.b** **Given** saya `FINANCE` atau `FIELD_STAFF`, **When** saya meminta dokumen, **Then** `403 FORBIDDEN` dan percobaan dicatat.
- **US-11.3** Sebagai pelanggan, data identitas saya dihapus sesuai retensi.
  - **AC-11.3.a** **Given** pesanan `SELESAI` atau `DIBATALKAN` lebih dari 30 hari lalu tanpa kasus `OPEN`, **When** job harian 02.00 WIB berjalan, **Then** file dihapus dari penyimpanan, `nik_enc` dan `storage_key` dikosongkan, `status = PURGED`, `purged_at` terisi.
  - **AC-11.3.b** **Given** pelanggan meminta penghapusan data lewat admin, **When** tidak ada kasus `OPEN`, **Then** penghapusan diselesaikan <= 3 hari kerja `[U]`.

**Validasi dan batas.** Periode retensi `[U]`, perlu review legal (OI-7): dokumen identitas dihapus 30 hari setelah `SELESAI` atau `DIBATALKAN`; untuk pesanan yang tidak pernah dibayar (`KEDALUWARSA`, penolakan ke-3), 7 hari; bila ada kasus `OPEN`, ditahan sampai kasus ditutup + 30 hari. Rincian lengkap di bagian 5.3.

**Kegagalan dan edge case.** Job penghapusan gagal: ALR-13 menyala, job berjalan ulang tiap jam sampai berhasil. Berkas hilang dari penyimpanan tetapi baris database ada: baris ditandai `PURGED` dan insiden dicatat. Akses dokumen dari akun staf yang dinonaktifkan: token ditolak, sesi dicabut.

---

## 4. Arsitektur Data dan Integrasi

### 4.1 Prinsip data

- DDL di bawah ditulis untuk PostgreSQL 15 sebagai spesifikasi acuan. Tech stack final ditentukan di OI-8. Jika memakai basis data lain, constraint `EXCLUDE` pada `availability_blocks` harus diganti dengan mekanisme penguncian yang setara dan diuji dengan skenario 20 submit bersamaan (bagian 5.1).
- Status dan jenis memakai `text` dengan `CHECK`, bukan `ENUM`, agar penambahan nilai tidak memerlukan perubahan tipe (lihat 7.3).
- Semua jumlah uang `BIGINT` dalam Rupiah. Semua waktu `timestamptz`. Tanggal sewa disimpan juga sebagai `date` zona WIB.
- Kunci primer `uuid`. Kode pesanan yang dibaca manusia: `TTM-YYMMDD-XXXX`.
- Data identitas (NIK, nomor rekening) dienkripsi di level aplikasi (AES-256-GCM, kunci dari KMS) sebelum disimpan (`*_enc`, `bytea`).

### 4.2 Skema tabel

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS citext;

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
  plate_class      text NOT NULL CHECK (plate_class IN ('PRIBADI','SEWA')),  -- OI-1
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

CREATE TABLE referral_partners (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name      varchar(100) NOT NULL,
  type      text NOT NULL CHECK (type IN ('PENGINAPAN','PEMANDU','AGEN_TRAVEL')),
  phone     varchar(16),
  bank_name varchar(50),
  bank_account_no_enc bytea,
  status    text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','ENDED'))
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
CREATE INDEX idx_bookings_customer     ON bookings (customer_id, created_at DESC);
CREATE INDEX idx_bookings_vehicle_dates ON bookings (vehicle_id, start_date, end_date);
CREATE INDEX idx_bookings_status       ON bookings (status, created_at);
CREATE INDEX idx_bookings_open_queue   ON bookings (created_at)
  WHERE status IN ('MENUNGGU_VERIFIKASI','MENUNGGU_PEMBAYARAN');

-- Sumber kebenaran ketersediaan. Periode setengah terbuka [start, end):
-- kendaraan yang kembali pada tanggal X dapat diambil pelanggan lain pada tanggal X.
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
CREATE INDEX idx_blocks_expiry ON availability_blocks (expires_at)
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
-- Satu perpanjangan PENDING per pesanan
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
CREATE INDEX idx_refunds_open ON refunds (requested_at) WHERE status IN ('REQUESTED','PROCESSING','FAILED');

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
CREATE INDEX idx_cases_open ON cases (due_at) WHERE status IN ('OPEN','IN_PROGRESS');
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
  amount_idr      bigint NOT NULL,            -- boleh negatif untuk ADJUSTMENT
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
```

**Aturan pelepasan blok `HOLD` yang kedaluwarsa.** Constraint `EXCLUDE` hanya memeriksa baris dengan `released_at IS NULL`. Sebelum menyisipkan blok baru, transaksi yang sama menjalankan:

```sql
UPDATE availability_blocks
   SET released_at = now()
 WHERE vehicle_id = $1 AND kind = 'HOLD' AND released_at IS NULL
   AND expires_at < now() AND period && $2::daterange;
```

Job terpisah menjalankan pernyataan yang sama tiap 1 menit untuk semua kendaraan dan mengubah pesanan terkait menjadi `KEDALUWARSA`.

### 4.3 Relasi

| Relasi | Kardinalitas |
|---|---|
| `partners` ke `vehicles` | 1 ke banyak |
| `vehicles` ke `vehicle_rates` | 1 ke banyak (periode tidak tumpang tindih) |
| `customers` ke `bookings` | 1 ke banyak |
| `vehicles` ke `bookings` | 1 ke banyak |
| `bookings` ke `availability_blocks` | 1 ke banyak (HOLD lalu CONFIRMED, perpanjangan) |
| `bookings` ke `identity_documents` | 1 ke maksimum 6 (2 jenis x 3 percobaan) |
| `bookings` ke `payments` | 1 ke banyak (maksimum 3 tagihan per tujuan) |
| `bookings` ke `deposits` | 1 ke 1 |
| `payments` ke `refunds` | 1 ke banyak |
| `bookings` ke `handovers` | 1 ke maksimum 2 (PICKUP, RETURN) |
| `handovers` ke `handover_photos` | 1 ke 6-20 |
| `bookings` ke `ratings` | 1 ke 0 atau 1 |
| `bookings` ke `cases` | 1 ke banyak |
| `referral_codes` ke `bookings` | 1 ke banyak (tiap pesanan maksimum 1 kode) |
| `revenue_share_params` ke `bookings` dan `payout_items` | 1 ke banyak (versi parameter yang berlaku) |
| `payout_periods` ke `payout_items` | 1 ke banyak |

### 4.4 Mesin status pesanan

| Dari | Ke | Pemicu | Syarat (guard) | Efek samping |
|---|---|---|---|---|
| (baru) | `DRAFT` | `POST /bookings` | Quote valid, email terverifikasi | Tidak ada blok. TTL 24 jam. |
| `DRAFT` | `MENUNGGU_VERIFIKASI` | `POST .../submit` | Dokumen wajib terunggah, persetujuan tercatat, kendaraan bebas, pesanan aktif pra-bayar < 2 | Blok `HOLD` 12 jam, notifikasi admin |
| `DRAFT` | `KEDALUWARSA` | Job TTL | Umur > 24 jam | Hapus file dokumen |
| `MENUNGGU_VERIFIKASI` | `MENUNGGU_PEMBAYARAN` | Admin setuju | Semua dokumen `APPROVED` | Buat tagihan, perpanjang `HOLD` ke 60 menit |
| `MENUNGGU_VERIFIKASI` | `DOKUMEN_DITOLAK` | Admin tolak | `reason_code` terisi | Email alasan |
| `MENUNGGU_VERIFIKASI` | `KEDALUWARSA` | Job | `HOLD` > 12 jam tanpa keputusan | Lepas blok, tawarkan ajukan ulang |
| `DOKUMEN_DITOLAK` | `MENUNGGU_VERIFIKASI` | Unggah ulang | `attempt_no` <= 3 | `HOLD` diperpanjang 12 jam sejak unggah ulang |
| `DOKUMEN_DITOLAK` | `DIBATALKAN` | Penolakan ke-3 atau 24 jam tanpa unggah ulang | n/a | Lepas blok |
| `MENUNGGU_PEMBAYARAN` | `DIBAYAR` | Webhook `payment.paid` | Tanda tangan valid, jumlah cocok | `paid_at`, `share_param_id` |
| `MENUNGGU_PEMBAYARAN` | `KEDALUWARSA` | Webhook `payment.expired` atau job | Lewat 60 menit | Lepas blok |
| `MENUNGGU_PEMBAYARAN` | `DIBATALKAN` | Pelanggan batal | n/a | Batalkan tagihan, lepas blok |
| `DIBAYAR` | `DIKONFIRMASI` | Otomatis | Blok masih milik pesanan atau dapat dipasang ulang | Blok `CONFIRMED`, e-voucher |
| `DIKONFIRMASI` | `BERJALAN` | Serah terima disimpan | Dalam jendela ambil, QR cocok | `handovers PICKUP` |
| `DIKONFIRMASI` | `DIBATALKAN` | Pelanggan, admin, atau no-show | Kebijakan F6 | Hitung refund |
| `BERJALAN` | `BERJALAN` | Perpanjangan dibayar | Kendaraan bebas | `end_at` diperbarui |
| `BERJALAN` | `SELESAI` | Pengembalian disimpan | Checklist akhir lengkap | `completed_at`, deposit diproses, member dihitung |
| `DIBATALKAN` | `DIREFUND` | Refund `SUCCEEDED` | n/a | Notifikasi |

Semua transisi menaikkan `bookings.version` dan menulis satu baris `audit_logs`. Transisi yang tidak ada di tabel ditolak dengan `409 INVALID_STATE`.

### 4.5 Kontrak API

**Konvensi.** Base path `/api/v1`. Format `application/json; charset=utf-8` kecuali unggah (`multipart/form-data`). Autentikasi pelanggan: `Authorization: Bearer <access_token>` (berlaku 15 menit, refresh token 7 hari). Autentikasi admin: token terpisah dengan TOTP wajib (sesi 8 jam). Semua `POST` yang mengubah pesanan atau pembayaran mewajibkan header `Idempotency-Key` (UUID v4, disimpan 24 jam). Respons sukses: `{"data": ...}`. Daftar: `{"data": [...], "page": {"limit": 20, "next_cursor": null}}`, `limit` bawaan 20 maksimum 100. Waktu memakai ISO 8601 dengan offset `+07:00`. Semua respons memuat header `X-Request-Id`.

**Format error**

```json
{
  "error": {
    "code": "VEHICLE_UNAVAILABLE",
    "message": "Kendaraan tidak tersedia pada rentang tanggal tersebut.",
    "details": [{"field": "vehicle_id", "issue": "BLOCKED"}],
    "request_id": "0b9d6a4e-2f0c-4b52-9c0e-5a1a8c7d1f10"
  }
}
```

**Daftar endpoint**

| Method | Path | Auth | Fitur | Tahap |
|---|---|---|---|---|
| GET | `/vehicles` | Publik | F1 | T1 |
| GET | `/vehicles/{id}` | Publik | F1 | T1 |
| GET | `/vehicles/{id}/availability?month=YYYY-MM` | Publik | F1 | T1 |
| POST | `/quotes` | Publik | F1 | T1 |
| POST | `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/verify-email` | Publik | F2 | T1 |
| POST | `/bookings` | Pelanggan | F2 | T1 |
| GET | `/bookings/{id}` | Pelanggan | F2 | T1 |
| POST | `/bookings/{id}/documents` | Pelanggan | F2 | T1 |
| POST | `/bookings/{id}/submit` | Pelanggan | F2 | T1 |
| POST | `/bookings/{id}/payments` | Pelanggan | F3 | T1 |
| POST | `/bookings/{id}/cancel` | Pelanggan | F6 | T1 |
| POST | `/bookings/{id}/extensions` | Pelanggan | F7 | T2 |
| POST | `/bookings/{id}/rating` | Pelanggan | F9 | T2 |
| POST | `/promo/validate` | Pelanggan | F8 | T2 |
| POST | `/webhooks/payment` | Tanda tangan gateway | F3 | T1 |
| GET | `/admin/bookings?status=&cursor=` | Admin | F5 | T1 |
| POST | `/admin/bookings/{id}/documents/{docId}/decision` | `ADMIN_OPS` | F2 | T1 |
| GET | `/admin/documents/{docId}/url` | `ADMIN_OPS` | F11 | T1 |
| POST | `/admin/bookings/{id}/handover` | `FIELD_STAFF`, `ADMIN_OPS` | F5 | T1 |
| POST | `/admin/bookings/{id}/extensions` | `ADMIN_OPS` | F7 | T1 |
| POST | `/admin/bookings/{id}/cancel` | `ADMIN_OPS` | F6 | T1 |
| POST | `/admin/cases`, PATCH `/admin/cases/{id}` | `ADMIN_OPS` | F5 | T1 |
| GET/POST | `/admin/vehicles`, PATCH `/admin/vehicles/{id}`, POST `/admin/vehicles/{id}/rates`, POST `/admin/vehicles/{id}/blocks` | `ADMIN_OPS` | F5 | T1 |
| GET | `/admin/tasks?channel=WHATSAPP` | `ADMIN_OPS` | F4 | T1 |
| POST | `/admin/payout-periods/{yyyy-mm}/reconcile`, `/close` | `FINANCE` | F10 | T1 |
| GET | `/admin/payout-periods/{yyyy-mm}/export?format=csv` | `FINANCE` | F10 | T1 |
| PUT | `/admin/revenue-share-params` | `SUPER_ADMIN` | F10 | T1 |
| PATCH | `/admin/ratings/{id}` | `ADMIN_OPS` | F9 | T2 |

**Kontrak rinci**

**1. `GET /api/v1/vehicles?type=MPV&start_date=2026-12-24&end_date=2026-12-27&scheme=DENGAN_SOPIR`**

Respons `200`:

```json
{
  "data": [
    {
      "id": "7d1c4f0e-6c7b-4f6e-9a0f-2f9a3d8b1c11",
      "type": "MPV",
      "name": "MPV 7 Penumpang A",
      "seats": 7,
      "photos": ["https://cdn.example/v/7d1c/1.webp"],
      "available": true,
      "daily_rate_idr": 400000,
      "driver_daily_idr": 250000
    }
  ],
  "page": {"limit": 20, "next_cursor": null}
}
```

Error: `400 VALIDATION_FAILED`, `429 RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`.

**2. `POST /api/v1/quotes`**

```json
{
  "vehicle_id": "7d1c4f0e-6c7b-4f6e-9a0f-2f9a3d8b1c11",
  "scheme": "DENGAN_SOPIR",
  "start_date": "2026-12-24",
  "end_date": "2026-12-27",
  "pickup_time": "09:00",
  "promo_code": "PENGGUNABARU"
}
```

Respons `200`:

```json
{
  "data": {
    "quote_token": "qt_eyJ2IjoxLCJ2aWQiOiI3ZDFjLi4uIn0.sig",
    "expires_at": "2026-12-10T09:15:00+07:00",
    "rental_days": 3,
    "lines": [
      {"code": "VEHICLE", "label": "MPV 7 Penumpang A x 3 hari", "unit_idr": 400000, "qty": 3, "amount_idr": 1200000},
      {"code": "DRIVER",  "label": "Sopir x 3 hari",             "unit_idr": 250000, "qty": 3, "amount_idr": 750000}
    ],
    "discount": {"type": "NEW_USER", "percent": 10, "base_idr": 1200000, "amount_idr": 120000},
    "total_idr": 1830000,
    "deposit_idr": 1000000,
    "payable_idr": 2830000
  }
}
```

Error: `400 VALIDATION_FAILED`, `404 NOT_FOUND`, `409 VEHICLE_UNAVAILABLE`, `422 PROMO_NOT_ELIGIBLE`, `429 RATE_LIMITED`.

**3. `POST /api/v1/bookings`** (membuat `DRAFT`)

Header: `Authorization`, `Idempotency-Key`.

```json
{
  "quote_token": "qt_eyJ2IjoxLCJ2aWQiOiI3ZDFjLi4uIn0.sig",
  "pickup_point": "Penginapan Contoh, Parapat",
  "renter": {"full_name": "Budi Santoso", "phone": "+6281234567890", "nik": "1206010101900001", "birth_date": "1990-01-01"},
  "consents": [
    {"purpose": "TERMS", "policy_version": "2026-12-01", "granted": true},
    {"purpose": "IDENTITY_VERIFICATION", "policy_version": "2026-12-01", "granted": true}
  ]
}
```

Respons `201`:

```json
{
  "data": {
    "id": "c3b8a2e4-1d0f-4a6b-8e57-0b2f6d9a4e22",
    "code": "TTM-261224-7K3Q",
    "status": "DRAFT",
    "vehicle_id": "7d1c4f0e-6c7b-4f6e-9a0f-2f9a3d8b1c11",
    "start_at": "2026-12-24T09:00:00+07:00",
    "end_at": "2026-12-27T09:00:00+07:00",
    "total_idr": 1830000,
    "deposit_idr": 1000000,
    "draft_expires_at": "2026-12-11T09:00:00+07:00"
  }
}
```

Error: `401 UNAUTHORIZED`, `403 EMAIL_NOT_VERIFIED`, `409 QUOTE_EXPIRED`, `409 PRICE_CHANGED`, `409 DUPLICATE_ACTIVE_BOOKING`, `422 VALIDATION_FAILED`, `429 RATE_LIMITED`.

**4. `POST /api/v1/bookings/{id}/documents`** (`multipart/form-data`: `doc_type`, `file`, `nik` untuk KTP, `sim_class` dan `sim_expiry` untuk SIM)

Respons `201`:

```json
{
  "data": {
    "id": "0f2e1d3c-9b8a-4c7d-a6e5-1f2a3b4c5d6e",
    "doc_type": "KTP",
    "attempt_no": 1,
    "status": "UPLOADED",
    "nik_masked": "************0001"
  }
}
```

Error: `400 UPLOAD_INCOMPLETE`, `408 UPLOAD_TIMEOUT`, `409 INVALID_STATE`, `413 PAYLOAD_TOO_LARGE`, `415 UNSUPPORTED_MEDIA_TYPE`, `422 FILE_REJECTED`, `429 RATE_LIMITED`.

**5. `POST /api/v1/bookings/{id}/submit`**

Body kosong `{}`. Respons `200`:

```json
{
  "data": {
    "id": "c3b8a2e4-1d0f-4a6b-8e57-0b2f6d9a4e22",
    "status": "MENUNGGU_VERIFIKASI",
    "hold_expires_at": "2026-12-10T21:05:00+07:00",
    "verification_sla": "Maksimum 2 jam pada jam layanan 07.00-21.00 WIB"
  }
}
```

Error: `409 VEHICLE_UNAVAILABLE` (dengan `alternatives`), `409 INVALID_STATE`, `422 DOCUMENTS_INCOMPLETE`, `429 RATE_LIMITED`.

**6. `POST /api/v1/admin/bookings/{id}/documents/{docId}/decision`**

```json
{"decision": "REJECT", "reason_code": "BLUR", "note": "Foto KTP buram, NIK tidak terbaca."}
```

atau `{"decision": "APPROVE"}`. Respons `200`:

```json
{"data": {"booking_status": "DOKUMEN_DITOLAK", "document_status": "REJECTED", "attempts_left": 2}}
```

Error: `403 FORBIDDEN`, `404 NOT_FOUND`, `409 INVALID_STATE`, `422 VALIDATION_FAILED`.

**7. `POST /api/v1/bookings/{id}/payments`** (membuat atau membuat ulang tagihan; otomatis dipanggil saat persetujuan, dapat dipanggil ulang pelanggan)

Respons `201`:

```json
{
  "data": {
    "payment_id": "5a6b7c8d-1e2f-4a3b-9c4d-5e6f7a8b9c0d",
    "external_id": "TTM-261224-7K3Q-P1",
    "rental_idr": 1830000,
    "deposit_idr": 1000000,
    "amount_idr": 2830000,
    "expires_at": "2026-12-10T10:20:00+07:00",
    "payment_url": "https://pay.example/inv/abc123"
  }
}
```

Error: `409 INVALID_STATE`, `409 VEHICLE_UNAVAILABLE`, `422 PAYMENT_LIMIT_REACHED`, `502 GATEWAY_UNAVAILABLE`, `504 GATEWAY_TIMEOUT`.

**8. `POST /api/v1/webhooks/payment`** (bentuk setelah adapter penyedia, nama field aktual mengikuti OI-2)

Header: tanda tangan dan timestamp sesuai penyedia.

```json
{
  "event_id": "evt_8f2c1a77",
  "type": "payment.paid",
  "external_id": "TTM-261224-7K3Q-P1",
  "gateway_invoice_id": "inv_abc123",
  "amount": 2830000,
  "currency": "IDR",
  "method": "QRIS",
  "fee": 56600,
  "paid_at": "2026-12-10T10:14:22+07:00"
}
```

Respons `200 {"received": true}` dalam p95 <= 300 ms. Error: `401 INVALID_SIGNATURE`, `400 STALE_TIMESTAMP`. Pemrosesan lanjutan lewat antrean. Event duplikat dijawab `200`.

**9. `POST /api/v1/bookings/{id}/cancel`**

```json
{"reason": "Jadwal perjalanan berubah"}
```

Respons `200`:

```json
{
  "data": {
    "status": "DIBATALKAN",
    "refund": {"rental_idr": 915000, "deposit_idr": 1000000, "total_idr": 1915000, "policy": "50_PERCENT_24_TO_48H"}
  }
}
```

Error: `404 NOT_FOUND`, `409 INVALID_STATE`, `429 RATE_LIMITED`.

**10. `POST /api/v1/admin/bookings/{id}/handover`** (`kind` = `PICKUP` atau `RETURN`, `multipart/form-data` dengan bagian `payload` JSON dan `photos[]`)

```json
{
  "kind": "PICKUP",
  "performed_at": "2026-12-24T09:07:00+07:00",
  "odometer_km": 15230,
  "fuel_level": 6,
  "checklist": {"engine": "OK", "brake": "OK", "tire": "OK", "light": "OK", "documents": "OK", "equipment": "OK", "cleanliness": "NOT_OK", "note_cleanliness": "Kursi belakang berdebu"},
  "photos": [{"angle": "FRONT"}, {"angle": "REAR"}, {"angle": "LEFT"}, {"angle": "RIGHT"}, {"angle": "DASHBOARD"}, {"angle": "OTHER"}],
  "customer_ack": true,
  "offline_captured": false
}
```

Respons `201 {"data": {"handover_id": "...", "booking_status": "BERJALAN"}}`. Error: `403 FORBIDDEN`, `409 INVALID_STATE`, `409 ALREADY_RECORDED`, `422 VALIDATION_FAILED` (foto kurang dari 6, checklist tidak lengkap).

**11. `GET /api/v1/admin/payout-periods/2027-01/export?format=csv`** (`FINANCE`)

Respons `200 text/csv` dengan kolom: `booking_code,period,recipient_type,recipient_name,line_kind,base_idr,percent,amount_idr,gateway_fee_idr,status`. Error: `403 FORBIDDEN`, `404 NOT_FOUND`.

**Kode error HTTP**

| HTTP | `error.code` | Arti |
|---|---|---|
| 400 | `VALIDATION_FAILED`, `UPLOAD_INCOMPLETE`, `STALE_TIMESTAMP` | Input tidak valid atau permintaan terpotong |
| 401 | `UNAUTHORIZED`, `INVALID_SIGNATURE` | Token atau tanda tangan tidak valid |
| 403 | `FORBIDDEN`, `EMAIL_NOT_VERIFIED` | Peran tidak berhak atau email belum diverifikasi |
| 404 | `NOT_FOUND` | Sumber daya tidak ada atau bukan milik pemanggil |
| 408 | `UPLOAD_TIMEOUT` | Unggahan melebihi 30 detik |
| 409 | `VEHICLE_UNAVAILABLE`, `QUOTE_EXPIRED`, `PRICE_CHANGED`, `DUPLICATE_ACTIVE_BOOKING`, `INVALID_STATE`, `ALREADY_RECORDED`, `ALREADY_RATED`, `PROMO_ALREADY_USED`, `EXTENSION_UNAVAILABLE`, `EXTENSION_IN_PROGRESS`, `PERIOD_ALREADY_CLOSED` | Konflik status atau data |
| 413 | `PAYLOAD_TOO_LARGE` | Berkas lebih dari 5 MB |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | Bukan JPEG atau PNG |
| 422 | `FILE_REJECTED`, `DOCUMENTS_INCOMPLETE`, `PROMO_NOT_ELIGIBLE`, `REFERRAL_SELF_USE`, `PAYMENT_LIMIT_REACHED` | Aturan bisnis tidak terpenuhi |
| 429 | `RATE_LIMITED` | Batas laju terlampaui, header `Retry-After` |
| 500 | `INTERNAL_ERROR` | Kesalahan tak terduga. `request_id` dikembalikan. |
| 502 | `GATEWAY_UNAVAILABLE` | Gateway menolak atau tidak tersedia |
| 503 | `SERVICE_UNAVAILABLE` | Sistem dalam pemeliharaan atau kelebihan beban |
| 504 | `GATEWAY_TIMEOUT` | Gateway tidak membalas dalam 5 detik |

### 4.6 Integrasi pihak ketiga

| Integrasi | Arah | Spesifikasi | Status |
|---|---|---|---|
| **Payment gateway** | Dua arah | Halaman pembayaran milik penyedia (hosted), tanpa data kartu di sistem. Metode: QRIS, VA, dompet digital. Webhook: tanda tangan diverifikasi sebelum diproses, toleransi timestamp 5 menit, alamat IP penyedia di allowlist, `event_id` unik. API: buat tagihan, ambil status tagihan, ajukan refund (dengan idempotency key), unduh laporan settlement harian. Uji sandbox lalu produksi. Syarat pendaftaran non-badan usaha harus dipastikan (OI-2). | Penyedia `[TBD]` |
| **WhatsApp** | Keluar dan masuk | T1: aplikasi WhatsApp Business, template tersimpan, balasan otomatis dan FAQ, nomor darurat lapangan. T2: WhatsApp Business API lewat penyedia resmi, template harus disetujui, opt-in tercatat. Biaya dan batasan BOT belum diketahui (OI-6). | `[TBD]` |
| **Email transaksional** `[U]` | Keluar | Verifikasi akun, tautan bayar, e-voucher, pengingat. SPF, DKIM, DMARC dikonfigurasi. Dibutuhkan karena WhatsApp T1 semi-otomatis tidak bisa mengirim OTP atau tautan secara otomatis. Dependensi baru, belum ada di sumber. | Penyedia `[TBD]` |
| **Penyimpanan objek** | Dua arah | Bucket privat, enkripsi sisi-server, enkripsi amplop level aplikasi untuk dokumen identitas, URL bertanda tangan 5 menit, tanpa akses publik. Lokasi pusat data `[TBD]`. | `[TBD, OI-8]` |
| **Google Search Console dan Google Maps** | Konfigurasi | Sitemap, verifikasi properti, profil bisnis. Tidak ada integrasi API. | Siap didaftarkan |
| **Layanan eksternal (pemandu, penginapan)** | Pencatatan | Admin mencatat `external_services` per pesanan, komisi 10%. Tarif ditetapkan pihak eksternal. | T2 |
| **Pemantauan dan log** | Keluar | Penyedia log, metrik, dan alert belum dipilih. Alert harus mampu mengirim ke WhatsApp atau email on-call. | `[TBD, OI-8]` |
