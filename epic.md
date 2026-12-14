# Epic PRD — Platform Web Rental Kendaraan Wisata Toba (Tao Toba Mobility)

> **Cara membaca dokumen ini.** Disusun dari *Proposal PKM-K Tao Toba Mobility* dan *Business Model Canvas (BMC)*. Hal yang **tidak ada di sumber** ditulis `[TBD]` dan tidak dikarang. Rujukan `(P x.y)` = Bab/subbab proposal, `(BMC)` = berkas BMC. Tanda `T-xx` = temuan konsistensi (Lampiran B), `OI-x` = item terbuka. Detail teknis dan diagram *sequence* ada di [`arch.md`](./arch.md). Daftar perubahan yang harus disalin ke BMC/proposal ada di [`perubahan-v0.2.md`](./perubahan-v0.2.md).

---

## 1. Nama Epic

**Platform Web Rental Kendaraan Wisata Toba** (nama usaha: *Tao Toba Mobility*)

---

## 2. Status Dokumen

| Atribut | Nilai |
|---|---|
| Status | **Draft** |
| Versi | `v0.2` |
| Terakhir Diperbarui | `2026-11-19` |
| Base path | `docs/plan` (default — belum dikonfirmasi pengguna) |
| Owner | `[TBD — owner: ]` |
| Reviewer / Approver | `[TBD — reviewer: ]` |
| Sumber | Proposal PKM-K (disusun 8 Oktober 2026), BMC |
| Dokumen terkait | `arch.md`, `perubahan-v0.2.md` |

**Sign-off** (tidak ada yang dikonfirmasi pengguna):

- [ ] Produk — `[TBD — owner: ]`
- [ ] Engineering — `[TBD — owner: ]`
- [ ] Keuangan — `[TBD — owner: ]`
- [ ] Legal/Compliance — `[TBD — owner: ]`

**Riwayat versi**

| Versi | Tanggal | Perubahan |
|---|---|---|
| v0.1 | 2026-11-19 | Draf awal dari proposal dan BMC |
| v0.2 | 2026-11-19 | Penerapan rekomendasi T-01 s.d. T-10: gate legal, bagi hasil sebagai parameter + sensitivitas, proyeksi kas dihitung ulang, kebijakan tanggung jawab, rilis bertahap, penyelarasan BMC, privasi data |

---

## 3. Latar Belakang

**Masalah (wisatawan).** Daya tarik Danau Toba tersebar di banyak titik (Parapat, Tomok, Tuktuk, Pangururan, Balige, dll.) dengan jarak jauh dan jalan berkelok, sedangkan banyak objek wisata tidak terjangkau angkutan umum (P 1.1). Wisatawan tanpa kendaraan pribadi harus mencari rental secara manual: bertanya di lokasi, menelusuri media sosial satu per satu, atau menerima tawaran calo tanpa kepastian harga, ketersediaan, dan kondisi kendaraan (P 1.1).

**Masalah (penyedia lokal).** Sebagian besar pelaku rental lokal belum punya website sehingga tidak muncul di pencarian Google (P 1.1, 1.2).

**Bukti yang dikutip.**

| Klaim | Sumber | Status validasi |
|---|---|---|
| Kunjungan wisatawan ke kawasan Danau Toba > 2,5 juta | BPS Sumut 2025, dikutip di P 1.2 | `[Keyakinan tim — belum divalidasi: angka belum diverifikasi ke sumber asli]` |
| 78% dari 50 wisatawan sulit menemukan info sewa kendaraan yang terpercaya dan transparan | Survei pendahuluan tim (P 1.2, 3.2) | `[Keyakinan tim — belum divalidasi: instrumen/rekap dirujuk sebagai "Lampiran 7" yang tidak ada di berkas; sampel n=50 kecil. Tindakan: T-10]` |
| Pasar bersifat musiman (libur sekolah, akhir tahun, festival) | P 1.2 | `[Keyakinan tim — belum divalidasi: ___]` |

**Biaya jika tidak dikerjakan.** Wisatawan tetap bergantung pada pencarian manual/calo; pemilik kendaraan lokal tetap tanpa kanal pemasaran daring; peluang usaha mahasiswa/UMKM di sektor jasa transportasi wisata tidak terwujud. Kuantifikasi: `[TBD — baseline diperlukan]`.

**Konteks program.** PKM-K 2026 (tema Pemerataan Ekonomi, Penguatan UMKM), dana Rp9.000.000 (Belmawa Rp7.000.000, Perguruan Tinggi Rp2.000.000), durasi 4 bulan (P 4.2, 4.3).

---

## 4. Tujuan & OKR

**Link OKR perusahaan:** `[TBD — OKR perusahaan belum disebutkan]`. Induk program: PKM-K 2026 tema Pemerataan Ekonomi, Penguatan UMKM (P 1.1).

**Objective:** Wisatawan Danau Toba dapat menemukan, memesan, membayar, dan menerima kendaraan sewa secara transparan melalui kanal web, dengan armada milik mitra lokal, dan usaha beroperasi secara sah dan layak finansial.

| # | Key Result | Baseline | Target | Sumber target |
|---|---|---|---|---|
| KR1 | Transaksi sewa selesai selama masa program | 0 | **Minimum ≥ 50** (proposal). **Target internal ≥ 60** *(usulan v0.2, T-06, perlu persetujuan)* | P 1.7, 4.1; usulan |
| KR2 | Mitra pemilik kendaraan yang menandatangani perjanjian | 0 | ≥ 5 mitra, 9 unit (6 motor + 3 mobil) | P 3.1b, 4.1 |
| KR3 | Titik impas bulanan | n/a | ≤ 17 hari-sewa/bulan pada porsi usaha 70%; 20 pada 60%; 24 pada 50% (tabel §10) | P 2.6; hitung ulang v0.2 |
| KR4 | Waktu verifikasi dokumen identitas | n/a | ≤ 2 jam pada jam layanan | P Tabel 7 |
| KR5 | Respons admin WhatsApp | n/a | ≤ 15 menit (07.00–21.00 WIB) | P Tabel 8 |
| KR6 | Rata-rata rating sopir | n/a | ≥ 4,5 | P Tabel 8 |
| KR7 | **Gate 0 (legal dan gateway) lulus sebelum peluncuran** | Belum | Ya/Tidak | Usulan v0.2 (T-01) |

---

## 5. Ruang Lingkup

### Dalam lingkup (In-scope)
- Website responsif *mobile-first*: katalog armada, tarif, ketersediaan per tanggal, kalkulator biaya (lepas kunci / dengan sopir).
- Pemesanan mandiri maksimal 5 langkah, unggah dan verifikasi KTP/SIM, pembayaran penuh via payment gateway, e-voucher, konfirmasi WhatsApp.
- Akun member (Silver/Gold), diskon, kode referral, rating dan ulasan, perpanjang sewa.
- **Panel admin** (verifikasi dokumen, status pesanan, inventaris, penugasan, serah terima, moderasi, rekap) *(ditambah v0.2, T-05)*.
- **Kebijakan sewa**: pembatalan/refund, keterlambatan, kerusakan, kecelakaan, deposit, BBM *(ditambah v0.2, T-04; angka `[TBD]`)*.
- Panduan rute wisata, rekomendasi destinasi, cross-selling layanan eksternal (komisi 10%).
- Dukungan pelanggan WhatsApp; operasional lapangan (pemeriksaan dan serah terima dengan foto kondisi).
- Rekapitulasi bagi hasil mitra, imbalan referral, laporan keuangan.
- SEO, Google Search Console, profil Google Maps, akun Instagram/TikTok.
- **Pelaksanaan bertahap**: Tahap 1 (MVP) dan Tahap 2 (lihat §8.1, §15).

### Di luar lingkup (Out-of-scope) beserta alasan

| Item | Alasan |
|---|---|
| Aplikasi *native* Android/iOS | Channel ditetapkan web/mobile non-fisik berupa website responsif + WhatsApp (P 3.7) |
| Gerai/kantor penjualan fisik | Titik temu hanya untuk *delivery* (P 3.7) |
| Titik serah terima Bandara Silangit dan pelabuhan | Menunggu izin pengelola (P 2.1, 2.7) |
| Versi bahasa Inggris | Pengembangan jangka panjang (P 2.7) |
| **Produk asuransi perjalanan untuk penyewa** | Ditunda (P 2.7). Pemilik kendaraan menanggung asuransi kendaraan (P 2.4). **BMC harus diubah — T-07** |
| **Iklan/sponsor, komisi asuransi, biaya penjemputan di luar area standar, kontrak sewa B2B** | Ada di BMC, tidak ada alur/tarif di proposal. **Ditunda ke tahap setelah program, bukan pendapatan program — T-07** |
| **Layanan antar-jemput "gratis"** | Proposal hanya mengenal serah terima di titik temu. **BMC harus disesuaikan — T-07** |
| Perluasan armada di luar 9 unit, destinasi lain | Jangka panjang (P 2.7) |
| Sertifikasi tambahan di luar legalitas dasar | Jangka panjang (P 2.7) |

> Legalitas dasar (NIB, izin penyewaan, status pelat) **dipindah dari "pasca-program" menjadi syarat sebelum peluncuran (Gate 0)** — T-01.

---

## 6. Hipotesis

**H1 — Penemuan dan transparansi mendorong pemesanan**
- *Kami yakin bahwa* website yang mudah ditemukan di Google dengan tarif transparan dan kalkulator otomatis
- *untuk* wisatawan non-pemilik kendaraan di kawasan Toba
- *akan menghasilkan* pemesanan daring yang cukup untuk melampaui target program.
- *Kami akan tahu benar jika* ≥ 60 transaksi selesai (internal) dan minimal ≥ 50 (proposal) sampai akhir program. *Salah jika* < 50.
- **Tingkat keyakinan:** Sedang–Rendah. Survei n=50 belum terverifikasi. Dengan layanan hanya 2 bulan, proyeksi proposal ≈ 51 transaksi (selisih 2%) dengan asumsi 2,25 hari/transaksi dari skenario uji, bukan data pasar. Dengan soft launch di akhir bulan ke-2 (± 2,5 bulan operasi) proyeksi ≈ 64 transaksi (§10).

**H2 — Model bagi hasil menarik bagi pemilik kendaraan**
- *Kami yakin bahwa* porsi pemilik 30% / usaha 70% (parameter, bukan angka mati — T-02)
- *untuk* pemilik kendaraan lokal
- *akan membuat mereka bersedia* menyediakan armada.
- *Kami akan tahu benar jika* ≥ 5 mitra menandatangani perjanjian dan 9 unit tersedia di akhir bulan ke-1. *Salah jika* < 5 mitra atau penolakan karena porsi bagi hasil, maka porsi diuji ulang dengan tabel sensitivitas §10.
- **Tingkat keyakinan:** Rendah. `[Keyakinan tim — belum divalidasi: belum ada bukti minat calon mitra]`. Pemilik masih menanggung pajak dan asuransi (P 2.4).

**H3 — Rujukan mitra dan program member menaikkan perolehan dan pembelian ulang**
- *Kami yakin bahwa* kode referral dan member Silver/Gold
- *untuk* wisatawan muda dan keluarga
- *akan menghasilkan* sebagian transaksi dari rujukan dan pemesanan ulang.
- *Kami akan tahu benar jika* porsi pesanan ber-kode referral `[TBD — proposal hanya berasumsi 20% untuk simulasi biaya]` dan ada pemesanan ulang `[TBD]`.
- **Tingkat keyakinan:** Rendah. Belum ada data.

---

## 7. User Journeys

### J1 — Backpacker memesan motor (lepas kunci), end-to-end
1. Mencari "rental motor Danau Toba", menemukan website atau profil Google Maps.
2. Membuka katalog, melihat tarif dan ketersediaan (motor matic Rp100.000/hari).
3. Mengisi tanggal dan skema → total biaya otomatis.
4. Memasukkan kode pengguna baru bila ada (10%, min. 2 hari, sekali pakai) *(Tahap 2)*.
5. Menyetujui syarat sewa dan kebijakan (BR-13 s.d. BR-18), mengunggah KTP dan SIM, memberi persetujuan data pribadi.
6. Admin memverifikasi (maks. 2 jam jam layanan).
7. **Setelah dokumen valid**, membayar penuh (plus deposit bila berlaku) via payment gateway → e-voucher dan panduan rute lewat WhatsApp.
8. Bertemu tenaga lapangan di titik temu → pemeriksaan, formulir dan foto kondisi → menerima kunci, helm SNI, jas hujan.
9. Menggunakan kendaraan; WhatsApp/nomor darurat tersedia.
10. Mengembalikan kendaraan → pemeriksaan ulang → deposit dikembalikan sesuai BR-17 → tautan rating → status member naik.

### J2 — Keluarga memesan MPV dengan sopir lewat rujukan penginapan
1. Penginapan membagikan brosur digital/QR berisi kode referral.
2. Keluarga memilih MPV dengan sopir (Rp400.000 + Rp250.000/hari; 3 hari = Rp1.950.000).
3. Kode referral tercatat; alur verifikasi dan pembayaran seperti J1.
4. Sopir lokal menjemput di titik temu dan mengantar rute wisata.
5. Perpanjang sewa dari akun (Tahap 1: lewat admin WhatsApp; Tahap 2: tombol di akun) → cek ketersediaan, tagihan tambahan dibayar via gateway.
6. Selesai: rating kendaraan, layanan, sopir. Penginapan menerima 10% dari komisi usaha pada pesanan ber-kode, dibayar bulanan.

### J3 — Calon batal sebelum berangkat
1. Pelanggan mengajukan pembatalan melalui akun atau WhatsApp.
2. Sistem menerapkan BR-13 (batas waktu, persentase refund `[TBD]`).
3. Refund diproses via gateway ke metode bayar asal, ketersediaan dilepas, status Dibatalkan.

### J4 — Mitra pemilik kendaraan
1. Menyerahkan kendaraan dan surat (STNK, pajak) untuk didata, diperiksa, difoto; menyepakati perjanjian bagi hasil (porsi final `[TBD — OI-3]`).
2. Kendaraan tampil di katalog dengan jadwal ketersediaan.
3. Tiap bulan menerima rekap transaksi dan transfer bagiannya.

### J5 — Admin/operasional
1. Menerima notifikasi pesanan dan dokumen, memverifikasi/menolak dengan alasan.
2. Mengonfirmasi pesanan, menugaskan tenaga lapangan/sopir.
3. Menyimpan formulir serah terima dan pengembalian, mencatat kerusakan.
4. Moderasi ulasan; tindak lanjut rating ≤ 3 dalam 24 jam.
5. Rekonsiliasi bulanan: gateway, bagi hasil mitra, imbalan referral, komisi eksternal.

---

## 8. Kebutuhan Bisnis

### 8.1 Kebutuhan fungsional

Prioritas dan tahap adalah **usulan** (proposal tidak memberinya), belum divalidasi. **T1** = Tahap 1 (MVP, target soft launch akhir bulan ke-2). **T2** = Tahap 2 (bulan ke-3 dan ke-4).

| ID | Kebutuhan | Prioritas | Tahap | Sumber |
|---|---|---|---|---|
| FR-01 | Katalog armada: jenis, spesifikasi, foto, tarif, skema | Must | T1 | P 1.3, 3.3 |
| FR-02 | Ketersediaan per kendaraan per rentang tanggal | Must | T1 | P 3.2, Tabel 5 |
| FR-03 | Kalkulator biaya otomatis (BR-01) | Must | T1 | P 3.2 |
| FR-04 | Validasi tanggal: minimal 1 hari | Must | T1 | P Tabel 5 |
| FR-05 | Pemesanan mandiri maksimal 5 langkah | Must | T1 | P Tabel 7 |
| FR-06 | Unggah KTP/SIM dan verifikasi admin; **verifikasi mendahului pembayaran** | Must | T1 | P Tabel 5, 7; keputusan v0.2 |
| FR-07 | Pembayaran penuh via gateway (QRIS, VA, dompet digital), status berhasil/gagal/kedaluwarsa, **termasuk deposit refundable** | Must | T1 | P 1.3, Tabel 5; T-04 |
| FR-08 | E-voucher dan konfirmasi WhatsApp: T1 semi-otomatis (template), T2 otomatis via BOT/API | Must | T1→T2 | P 3.2, Tabel 7 |
| FR-09 | Mesin diskon (BR-03 s.d. BR-06) | Should | T2 | P 3.8 |
| FR-10 | Akun member Silver/Gold | Should | T2 | P 3.8b |
| FR-11 | Kode referral pelanggan dan mitra. Sebelum T2, atribusi dicatat manual admin | Should | T2 | P Tabel 7, 9 |
| FR-12 | Rating dan ulasan dimoderasi | Should | T2 | P Tabel 8 |
| FR-13 | Perpanjang sewa. T1 lewat admin, T2 tombol di akun | Should | T1→T2 | P Tabel 9 |
| FR-14 | Panduan rute wisata (web sederhana di T1, PDF di T2), nomor darurat | Should | T1 | P Tabel 8 |
| FR-15 | Cross-selling layanan eksternal, komisi 10% | Could | T2 | P Tabel 9 |
| FR-16 | Dukungan WhatsApp: T1 auto-reply/FAQ WhatsApp Business + admin; T2 BOT 24 jam | Should | T1→T2 | P Tabel 8; T-08 |
| FR-17 | Formulir serah terima dan pengembalian dengan foto kondisi | Must | T1 | P 3.4 |
| FR-18 | **Panel admin minimal**: verifikasi dokumen, status pesanan, inventaris dan ketersediaan, penugasan, input serah terima, ekspor rekap | Must | T1 | T-05 |
| FR-19 | Rekap bagi hasil mitra, imbalan referral, komisi eksternal, biaya gateway (ekspor spreadsheet di T1, modul di T2) | Must | T1→T2 | P 2.4, 2.6 |
| FR-20 | SEO, Search Console, profil Maps | Must | T1 | P 3.3 |
| FR-21 | Halaman syarat sewa dan kebijakan (isi BR-13 s.d. BR-18) | Must | T1 | T-04 |
| FR-22 | **Persetujuan data pribadi dan penghapusan/anonimisasi data identitas sesuai retensi** | Must | T1 (persetujuan), T2 (otomatisasi hapus) | T-09 |

### 8.2 Aturan bisnis

| ID | Aturan | Sumber |
|---|---|---|
| BR-01 | Jumlah hari = tanggal kembali − tanggal pinjam (min. 1). Total = hari × (tarif kendaraan + tarif sopir bila dipilih) − diskon. Satuan sewa (hari kalender vs 24 jam): `[TBD — OI-5]` | P 3.2 |
| BR-02 | Tarif: motor matic 110–125 cc Rp100.000; MPV 7 penumpang lepas kunci Rp400.000; dengan sopir tambah Rp250.000 (total Rp650.000). BBM ditanggung penyewa. Tarif dapat disesuaikan musim liburan | P Tabel 1 |
| BR-03 | Silver (setelah 1 transaksi selesai) diskon 5%. Gold (3 transaksi atau ≥ 7 hari-sewa kumulatif) diskon 10% + prioritas konfirmasi musim liburan | P 3.8 |
| BR-04 | Pengguna baru: 10% untuk sewa pertama min. 2 hari, sekali per pelanggan. Referral pelanggan: teman 10%, pemberi kode 5% pada sewa berikutnya setelah sewa teman selesai | P Tabel 7, 9 |
| BR-05 | Musim sepi: 10% untuk sewa > 3 hari. Paket mingguan: 7 hari dibayar 6 hari | P Tabel 8 |
| BR-06 | Diskon atas tarif kendaraan (bukan sopir), tidak digabung, satu diskon terbesar, ditanggung komisi usaha | P 3.8 |
| BR-07 | **Bagi hasil sebagai parameter konfigurasi.** Nilai awal: mitra 30% dan usaha 70% dari tarif normal; nilai final `[TBD — OI-3, hasil validasi mitra]`. Upah sopir Rp250.000/hari diteruskan penuh. Pemilik menanggung pajak dan asuransi kendaraan, usaha menanggung perawatan ringan dan perlengkapan keselamatan | P 2.4; T-02 |
| BR-08 | Penyewa membayar penuh via gateway; bagian mitra ditransfer bulanan berdasarkan rekap | P 2.4 |
| BR-09 | Imbalan referral mitra 10% dari komisi usaha per pesanan ber-kode selesai. Komisi usaha 10% dari layanan eksternal | P Tabel 7, 9 |
| BR-10 | Content creator: maks. 3 kreator, 1 motor × 2 hari, tanpa honorarium; bagian mitra dari kas usaha | P Tabel 7 |
| BR-11 | Souvenir maks. Rp5.000/penyewa untuk sewa ≥ 3 hari | P Tabel 8 |
| BR-12 | Setiap penyewaan: perjanjian sewa sederhana dan catatan kondisi (formulir + foto) | P 2.4 |
| BR-13 | **Pembatalan dan refund.** Refund ke metode bayar asal via gateway. Batas waktu dan persentase refund `[TBD]`. Pembatalan oleh usaha (kendaraan tidak tersedia) → refund penuh *(usulan)* | T-04 |
| BR-14 | **Keterlambatan pengembalian.** Denda dan toleransi `[TBD]`, mengikuti satuan sewa BR-01 | T-04 |
| BR-15 | **Kerusakan.** Kondisi awal dan akhir dibandingkan lewat foto formulir. Penyewa bertanggung jawab atas kerusakan di luar keausan wajar. Nilai/prosedur klaim `[TBD]`; asuransi kendaraan oleh pemilik (BR-07) | T-04 |
| BR-16 | **Kecelakaan/kehilangan.** Penyewa melapor via WhatsApp/nomor darurat; pembagian biaya dan kewajiban pelaporan `[TBD — perlu review legal/compliance]` | T-04 |
| BR-17 | **Deposit.** Biaya terpisah yang dapat dikembalikan, dibayar via gateway bersama tagihan; nilai dan jangka waktu pengembalian `[TBD]`. **Usaha tidak menahan KTP/SIM asli** *(menggantikan frasa "deposit jaminan identitas" di P 2.4)* | T-04 |
| BR-18 | **BBM.** Ditanggung penyewa (P Tabel 1); ketentuan level BBM saat pengembalian `[TBD]` | T-04 |

### 8.3 Kebutuhan non-fungsional

| ID | Kebutuhan | Target |
|---|---|---|
| NFR-01 | Mobile-first, responsif | Lulus uji Tabel 5 (P) |
| NFR-02 | Kecepatan akses halaman | `[TBD]` |
| NFR-03 | Halaman terindeks Google | Terindeks (P Tabel 5) |
| NFR-04 | Perlindungan data pribadi sesuai UU No. 27 Tahun 2022; persetujuan eksplisit saat pendaftaran | `[TBD — perlu review legal/compliance: UU 27/2022]` |
| NFR-05 | Status pesanan konsisten dengan status gateway | Lulus uji sandbox (P Tabel 5) |
| NFR-06 | Ketersediaan layanan web | `[TBD]` |
| NFR-07 | Audit trail verifikasi, serah terima, perubahan pesanan | Periode retensi `[TBD]` |
| NFR-08 | **Data identitas terenkripsi saat disimpan, tidak ditampilkan penuh (masking)** | Ya *(usulan, T-09)* |
| NFR-09 | **Akses data identitas hanya admin berwenang, tercatat dalam log** | Ya *(usulan, T-09)* |
| NFR-10 | **Data identitas dihapus/dianonimkan setelah masa sewa + periode retensi** | Periode `[TBD — perlu review legal/compliance]` |

---

## 9. Metrik Keberhasilan

Baseline semua metrik = 0/tidak ada (usaha baru). Target hanya dicantumkan bila ada di sumber atau ditandai usulan.

| Jenis | Metrik | Definisi | Target | Sumber data | Frekuensi | Owner |
|---|---|---|---|---|---|---|
| Leading | Kunjungan organik dari pencarian | Sesi dari Google | `[TBD]` | Search Console | Mingguan | `[TBD — owner: ]` |
| Leading | Konversi kunjungan → pesanan dibayar | Pesanan dibayar ÷ sesi | `[TBD]` | Sistem + analitik | Mingguan | `[TBD — owner: ]` |
| Leading | Pesanan ber-kode referral | Pesanan ber-kode ÷ pesanan selesai | `[TBD]` | Sistem/catatan admin | Bulanan | `[TBD — owner: ]` |
| Leading | **Pesanan masuk per minggu sejak soft launch** | Pesanan dibuat | Dipantau untuk mengejar KR1 | Sistem | Mingguan | `[TBD — owner: ]` |
| Lagging | Transaksi sewa selesai | Pesanan berstatus Selesai | ≥ 50 (minimum), ≥ 60 (internal, usulan) | Sistem | Bulanan | `[TBD — owner: ]` |
| Lagging | Hari-sewa per bulan | Total hari sewa selesai | ≥ 17 (BEP 70%); 104 (target normal) | Sistem | Bulanan | `[TBD — owner: ]` |
| Lagging | Komisi usaha bersih | Komisi − diskon − biaya gateway − imbalan referral | Di atas biaya tetap Rp2.200.000/bulan | Rekap keuangan | Bulanan | `[TBD — owner: ]` |
| Lagging | Pemesanan ulang | Pelanggan ≥ 2 transaksi ÷ pelanggan | `[TBD]` | Sistem | Bulanan | `[TBD — owner: ]` |
| Guardrail | Rata-rata rating | Skor 1–5 | Sopir ≥ 4,5; rating ≤ 3 ditindaklanjuti ≤ 24 jam | Sistem | Mingguan | `[TBD — owner: ]` |
| Guardrail | Waktu verifikasi dokumen | Unggah → keputusan | ≤ 2 jam jam layanan | Sistem | Mingguan | `[TBD — owner: ]` |
| Guardrail | Respons admin WhatsApp | Pesan → balasan manusia | ≤ 15 menit (07.00–21.00 WIB) | WhatsApp | Mingguan | `[TBD — owner: ]` |
| Guardrail | Insiden kerusakan/kecelakaan/keselamatan | Jumlah per 100 transaksi | `[TBD]` | Formulir + support | Bulanan | `[TBD — owner: ]` |
| Guardrail | Kegagalan pembayaran dan selisih rekonsiliasi | % transaksi | `[TBD]` | Gateway vs sistem | Bulanan | `[TBD — owner: ]` |
| Guardrail | **Insiden data identitas (akses tidak sah/kebocoran)** | Jumlah | 0 *(usulan)* | Log akses | Bulanan | `[TBD — owner: ]` |

---

## 10. Nilai Bisnis

Angka berikut **asumsi proposal** (P 2.6) yang **dihitung ulang di v0.2** (T-02, T-03, T-06). Belum divalidasi.

### 10.1 Asumsi dasar

| Komponen | Nilai |
|---|---|
| Target volume normal | 72 hari-sewa motor + 32 hari-sewa mobil = 104 hari-sewa/bulan (± 38,5% dari kapasitas 270) |
| Bruto transaksi normal | Rp20.000.000/bulan (motor Rp7.200.000 + mobil Rp12.800.000) |
| Komisi usaha normal (porsi 70%) | Rp14.000.000/bulan |
| Biaya tetap bulanan | Rp2.200.000 |
| Biaya gateway | Asumsi 2% dari nilai transaksi (aktual tergantung penyedia) |

### 10.2 Sensitivitas porsi bagi hasil (T-02)

Rata-rata bruto per hari-sewa = Rp20.000.000 ÷ 104 ≈ Rp192.308. Biaya gateway ≈ Rp3.846 per hari-sewa.

| Porsi usaha / mitra | Komisi per hari-sewa | BEP sebelum gateway | BEP setelah gateway | % kapasitas 270 |
|---|---:|---:|---:|---:|
| 70% / 30% (proposal) | Rp134.615 | 16,3 → **17** | 16,8 → **17** | 6,3% |
| 60% / 40% | Rp115.385 | 19,1 → 20 | 19,7 → **20** | 7,4% |
| 50% / 50% | Rp96.154 | 22,9 → 23 | 23,8 → **24** | 8,9% |

Kesimpulan: pada tiga porsi tersebut titik impas tetap jauh di bawah target volume 104 hari-sewa. Menaikkan porsi mitra bukan ancaman kelayakan, sehingga porsi dapat disesuaikan setelah validasi mitra.

### 10.3 Arus kas dua tahun, dihitung ulang (T-03)

Perubahan terhadap proposal: layanan baru beroperasi mulai bulan ke-3 (P Tabel 12), sehingga **Semester 1 hanya punya 4 bulan operasi (bulan 3–6)**, bukan 6. Semester 2–4 tetap 6 bulan. Okupansi skenario Dasar mengikuti proposal (55%, 75%, 90%, 100%). Dua skenario lain adalah **asumsi ilustrasi** untuk uji ketahanan.

Rumus: arus kas = dana program (Sem 1: Rp9 jt) + komisi − RAB (Sem 1: Rp9 jt) − biaya operasional di luar RAB (Sem 1: Rp8,4 jt; lainnya Rp13,2 jt) − gateway 2%. Satuan: Rp juta.

| Skenario | Uraian | Sem 1 | Sem 2 | Sem 3 | Sem 4 |
|---|---|---:|---:|---:|---:|
| **Dasar** (okupansi proposal) | Okupansi | 55% | 75% | 90% | 100% |
| | Komisi | 30,80 | 63,00 | 75,60 | 84,00 |
| | Gateway | 0,88 | 1,80 | 2,16 | 2,40 |
| | Arus kas bersih | 21,52 | 48,00 | 60,24 | 68,40 |
| | **Saldo kas akhir** | **21,52** | **69,52** | **129,76** | **198,16** |
| **Konservatif** (30% tetap, ilustrasi) | Komisi | 16,80 | 25,20 | 25,20 | 25,20 |
| | Gateway | 0,48 | 0,72 | 0,72 | 0,72 |
| | Arus kas bersih | 7,92 | 11,28 | 11,28 | 11,28 |
| | **Saldo kas akhir** | **7,92** | **19,20** | **30,48** | **41,76** |
| **Di bawah BEP** (15% tetap, ilustrasi) | Komisi | 8,40 | 12,60 | 12,60 | 12,60 |
| | Gateway | 0,24 | 0,36 | 0,36 | 0,36 |
| | Arus kas bersih | −0,24 | −0,96 | −0,96 | −0,96 |
| | **Saldo kas akhir** | **−0,24** | **−1,20** | **−2,16** | **−3,12** |
| *Pembanding: proposal* | *Saldo kas akhir* | *36,48* | *84,48* | *144,72* | *213,12* |

Selisih Semester 1 terhadap proposal = Rp14,96 juta (komisi Rp15,4 jt lebih rendah, gateway Rp0,44 jt lebih rendah). Titik impas okupansi ≈ 16,2% dari target (≈ 17 hari-sewa).

**Belum dimasukkan:** diskon (ditanggung komisi usaha), imbalan referral (± Rp280.000/bulan jika 20% pesanan dirujuk, P 2.6), komisi layanan eksternal, souvenir, biaya WhatsApp API, biaya legal/izin `[TBD]`, deposit (bukan pendapatan). Saldo bukan laba. Hibah bersifat sekali dan nonoperasional.

### 10.4 Proyeksi transaksi (T-06)

Dasar: 104 hari-sewa × 55% = 57,2 hari-sewa/bulan; rata-rata 2,25 hari/transaksi (asumsi dari skenario uji, `[Keyakinan tim — belum divalidasi]`).

| Masa operasi | Hari-sewa | Transaksi | vs minimum 50 |
|---|---:|---:|---:|
| 2 bulan (peluncuran bulan 3, proposal) | 114 | ≈ 51 | 102% |
| ± 2,5 bulan (soft launch akhir bulan 2, v0.2) | 143 | ≈ 64 | 128% |
| 3 bulan | 172 | ≈ 76 | 152% |

Nilai lain di BMC (iklan/sponsor, komisi asuransi, biaya penjemputan luar area, kontrak B2B): `[TBD — belum ada estimasi; tidak dimasukkan]`.

**Nilai non-finansial.** Kanal pemasaran tambahan bagi rental lokal, peluang pendapatan bagi pemandu/penginapan, pengalaman wirausaha bagi tim (P 1.6).

---

## 11. Arsitektur Teknis (ringkasan)

Detail, model data, dan **sequence end-to-end** ada di [`arch.md`](./arch.md).

- **Gaya sistem:** website responsif + backend pemesanan + panel admin + integrasi gateway + WhatsApp + Google Search/Maps.
- **Pelaksanaan bertahap:** Tahap 1 (MVP) lalu Tahap 2 (§8.1).
- **Tech stack:** `[TBD — OI-8]`.
- **Pengembang:** `[TBD — OI-8]`. Pos "sewa dan jasa" di RAB sudah di batas maksimum 15% (P 4.2), sehingga masalah lingkup tidak diselesaikan dengan menambah dana jasa, melainkan dengan membatasi lingkup (MVP) atau membangun sendiri.
- **Integrasi:** gateway `[TBD]`, WhatsApp `[TBD]`, Google Search Console, Google Maps.
- **Ukuran (usulan awal):** keseluruhan **L**; MVP **M–L**.

---

## 12. FAQ

| # | Pertanyaan | Jawaban/status |
|---|---|---|
| 1 | Apakah ini aplikasi mobile? | Tidak. Website responsif + WhatsApp (P 3.7). |
| 2 | Siapa pemilik kendaraan? | Mitra pemilik lokal (P 1.1, 2.4). |
| 3 | Apakah penyewa membayar tunai? | Tidak; via gateway (P 1.3). |
| 4 | Siapa menanggung asuransi? | Pemilik menanggung pajak dan asuransi kendaraan (P 2.4). Asuransi perjalanan penyewa belum dirancang. |
| 5 | Kapan pembayaran dilakukan? | Setelah dokumen identitas valid (keputusan v0.2). |
| 6 | Apakah KTP/SIM asli ditahan? | Tidak (BR-17, usulan v0.2). |
| 7 | Apakah semua fitur ada saat peluncuran? | Tidak. Tahap 1 = MVP; Tahap 2 menambah fitur (§8.1). |

**Item terbuka**

| # | Item | Owner | Terkait |
|---|---|---|---|
| OI-1 | Persyaratan hukum menyewakan kendaraan pribadi (status pelat, izin) | `[TBD — owner: ]` | T-01 |
| OI-2 | Penyedia gateway dan syarat pendaftaran (individu vs badan usaha) | `[TBD — owner: ]` | T-01 |
| OI-3 | Porsi bagi hasil final setelah validasi mitra | `[TBD — owner: ]` | T-02 |
| OI-4 | Nilai angka kebijakan BR-13 s.d. BR-18 (refund, denda, deposit, klaim) | `[TBD — owner: ]` | T-04 |
| OI-5 | Satuan sewa: hari kalender atau 24 jam | `[TBD — owner: ]` | BR-01 |
| OI-6 | Jenis akun WhatsApp dan biaya (Business app vs API/BOT) | `[TBD — owner: ]` | T-08 |
| OI-7 | Periode retensi data identitas | `[TBD — owner: ]` | T-09 |
| OI-8 | Tech stack dan pengembang: (a) pihak ketiga, (b) tim sendiri, (c) platform siap pakai | `[TBD — owner: ]` | T-05 |
| OI-9 | Konfirmasi item BMC di luar proposal ditunda | `[TBD — owner: ]` | T-07 |
| OI-10 | Persetujuan target internal ≥ 60 transaksi dan jadwal soft launch akhir bulan ke-2 | `[TBD — owner: ]` | T-06 |

---

## 13. Risiko & Mitigasi *(seksi opsional)*

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Legalitas dan status pelat belum jelas | Operasi/pembayaran terhambat; `[TBD — perlu review legal/compliance: UU 22/2009 dan aturan dinas perhubungan]` | Gate 0 sebelum peluncuran (T-01) |
| Mitra menolak porsi 30% | Armada < 9 unit | Validasi dini, porsi sebagai parameter, tabel sensitivitas §10.2 (T-02) |
| Gateway belum disetujui | Pembayaran daring tidak aktif | Ajukan sejak bulan ke-1; jalur cadangan manual `[TBD]` |
| Sengketa kerusakan/kecelakaan | Kerugian | BR-13 s.d. BR-18, syarat sewa (T-04) |
| Kebocoran data KTP/SIM | Pelanggaran UU PDP, reputasi | NFR-08 s.d. NFR-10 (T-09) |
| Volume rendah di luar musim | KR1 tidak tercapai | Soft launch lebih awal, pantau mingguan (T-06) |
| Lingkup melebihi anggaran jasa website | Keterlambatan/kualitas | MVP bertahap; pos jasa sudah di batas 15% (T-05) |
| Proyeksi kas terlalu optimis | Keputusan salah | Tiga skenario §10.3 (T-03) |

---

## 14. Dependensi *(seksi opsional)*

| Dependensi | Jenis | Status |
|---|---|---|
| Hasil konsultasi legal (Dinas Perhubungan/ahli hukum) | Eksternal, **kritis, blokir peluncuran** | Belum dimulai |
| Penyedia payment gateway | Eksternal, kritis | `[TBD]` |
| Pemilik kendaraan mitra (≥ 5) | Eksternal, kritis | Belum ada perjanjian |
| Penyedia WhatsApp | Eksternal | `[TBD]` |
| Pengembang website | Internal/eksternal | `[TBD — OI-8]` |
| Penginapan, pemandu, agen travel | Eksternal, tidak kritis | Penjajakan |
| Bandara Silangit, otoritas pelabuhan | Eksternal, opsional | Penjajakan |
| Dinas Pariwisata/Perhubungan, agen asuransi | Eksternal | Penjajakan |
| Google Search Console / Maps | Eksternal | Siap didaftarkan |

---

## 15. Rencana Rilis *(seksi opsional)*

Berdasarkan jadwal proposal (P Tabel 12) dengan perubahan v0.2.

| Fase | Bulan | Isi | Gate keluar |
|---|---|---|---|
| 0 — Persiapan | 1 | Survei lokasi, perjanjian mitra (validasi porsi), konsultasi legal, ajukan gateway, desain | **Gate 0:** ≥ 5 mitra tertulis; jawaban legal pelat/izin; gateway diajukan; kebijakan BR-13 s.d. BR-18 terisi |
| 1 — Bangun & uji Tahap 1 (MVP) | 1–2 | FR Tahap 1, pengadaan perlengkapan, QC (Tabel 5), sandbox pembayaran | **Gate 1:** Tabel 5 lulus; 9 unit lolos pemeriksaan |
| 2 — Soft launch | Akhir bulan 2 | Peluncuran terbatas MVP | **Gate 2:** gateway mode produksi aktif; Gate 0 lulus |
| 3 — Tahap 2 dan operasi | 3–4 | Member, diskon, referral, rating, BOT, rekonsiliasi, evaluasi | Evaluasi KR1–KR7 |

---

## 16. Peta Stakeholder *(seksi opsional)*

Peran tim dari Lampiran 3 proposal. Penunjukan owner/approver dokumen ini belum ada.

| Pihak | Peran | Kepentingan |
|---|---|---|
| Ervinna Christine Debora (Ketua) | Strategi, hubungan mitra, pelaporan | Keberhasilan program |
| Angrini Necy Sirait | Keuangan, rekonsiliasi | Akurasi keuangan |
| Gebriel Marcel Glen Pakpahan | Website, SEO, gateway, member/rating/referral, pengujian | Kualitas produk |
| Theressia Olivia Simanjuntak | Pemasaran digital, referral | Perolehan pelanggan |
| Immanuel Simare Mare | Operasional armada, serah terima, support lapangan | Kualitas layanan |
| Dosen Pendamping | Pembimbingan | `[TBD — nama dan peran di dokumen ini]` |
| Mitra pemilik kendaraan | Penyedia armada | Pendapatan, keamanan aset |
| Penginapan, pemandu, agen travel | Perujuk | Imbalan 10% |
| Wisatawan (6 segmen; BMC harus diperbarui dari 5) | Pengguna | Kemudahan, transparansi, keselamatan |
| Belmawa, Institut Teknologi Del | Pendana | Kepatuhan PKM-K |

---

## Lampiran A — Laporan Validasi

| Seksi | Maks | v0.1 | v0.2 | Catatan v0.2 |
|---|---:|---:|---:|---|
| Nama Epic | 3 | 3 | 3 | |
| Status Dokumen | 5 | 3 | 3 | Reviewer belum bernama |
| Latar Belakang | 10 | 8 | 8 | Evidence belum terverifikasi (T-10 menunggu lampiran) |
| Tujuan & OKR | 10 | 8 | 8 | Link OKR perusahaan `TBD` |
| Ruang Lingkup | 8 | 8 | 8 | |
| Hipotesis | 8 | 7 | 7 | Target H3 `TBD` |
| User Journeys | 8 | 8 | 8 | 5 journey |
| Kebutuhan Bisnis | 12 | 9 | 10 | Kebijakan BR-13 s.d. 18 dan NFR privasi ditambah; angka kebijakan `TBD` |
| Metrik Keberhasilan | 10 | 7 | 7 | Banyak target `TBD` |
| Nilai Bisnis | 6 | 5 | 6 | Kas dihitung ulang, sensitivitas, 3 skenario |
| Arsitektur Teknis | 10 | 6 | 7 | Rilis bertahap; stack `TBD` |
| FAQ | 5 | 5 | 5 | |
| Bonus Mermaid | 5 | 5 | 5 | |
| **Total** | **100** | **82** | **85** | **Band 75–89: perbaiki peringatan** |

**Peringatan tersisa:** owner/reviewer kosong; tech stack kosong; banyak target metrik dan angka kebijakan kosong; hasil legal belum ada.

## Lampiran B — Status penerapan temuan

| ID | Tingkat | Status v0.2 | Bagian yang berubah |
|---|---|---|---|
| T-01 | Kritis | Diterapkan | §4 KR7, §5, §13, §14, §15 (Gate 0), OI-1/2 |
| T-02 | Kritis | Diterapkan (porsi tetap 70/30 sebagai nilai awal, final menunggu validasi) | BR-07, §6 H2, §10.2, OI-3 |
| T-03 | Kritis | Diterapkan | §10.3 (3 skenario), KR3 |
| T-04 | Kritis | Diterapkan struktur kebijakan; **angka menunggu pemilik** | BR-13 s.d. BR-18, FR-07, FR-21, J3, OI-4 |
| T-05 | Tinggi | Diterapkan | §8.1 kolom Tahap, FR-18, §11, §15, OI-8 |
| T-06 | Tinggi | Diterapkan (target internal menunggu persetujuan) | KR1, §6 H1, §10.4, §15, OI-10 |
| T-07 | Sedang | Diterapkan di PRD; **BMC dan proposal harus diubah** | §5, §10, §16, `perubahan-v0.2.md` |
| T-08 | Sedang | Diterapkan | FR-16, OI-6 |
| T-09 | Sedang | Diterapkan | NFR-08 s.d. NFR-10, FR-22, OI-7 |
| T-10 | Rendah | **Belum selesai**: butuh lampiran dari tim | §3 (ditandai), `perubahan-v0.2.md` |
