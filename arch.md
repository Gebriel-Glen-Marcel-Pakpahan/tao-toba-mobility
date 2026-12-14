# Arsitektur Teknis — Platform Web Rental Kendaraan Wisata Toba (Tao Toba Mobility)

| Atribut | Nilai |
|---|---|
| Status | **Draft** |
| Versi | `v0.2` |
| Terakhir Diperbarui | `2026-11-19` |
| Owner | `[TBD — owner: ]` |
| Dokumen induk | [`epic.md`](./epic.md) |
| Perubahan | Lihat [`perubahan-v0.2.md`](./perubahan-v0.2.md) |

> Arsitektur ini adalah **rancangan usulan** yang diturunkan dari alur di proposal (P 3.2, 3.3, 3.7, 3.8). Hal yang tidak ditentukan sumber ditulis `[TBD]`. ID `FR-xx`, `BR-xx`, `T-xx` merujuk ke `epic.md`.

---

## A1. Gambaran Umum

```mermaid
flowchart LR
    subgraph Pengguna
        W[Wisatawan]
        ADM[Admin]
        LAP[Tenaga Lapangan / Sopir]
        MIT[Mitra Pemilik Kendaraan]
        REF[Mitra Referral]
    end

    subgraph Platform["Tao Toba Mobility"]
        WEB[Website Responsif]
        API[Backend Pemesanan]
        ADMP[Panel Admin]
        DB[(Database)]
        FILES[(Penyimpanan Dokumen Identitas dan Foto)]
        RECON[Modul Rekonsiliasi dan Bagi Hasil]
    end

    subgraph Eksternal
        GS[Google Search dan Maps]
        PG[Payment Gateway]
        WA[WhatsApp BOT dan Admin]
    end

    W --> GS --> WEB
    W --> WEB
    WEB --> API
    API --> DB
    API --> FILES
    API <--> PG
    API --> WA
    WA --> W
    ADM --> ADMP --> API
    LAP --> ADMP
    RECON --> DB
    RECON --> MIT
    RECON --> REF
```

---

## A2. Tech Stack

| Lapisan | Pilihan | Status |
|---|---|---|
| Frontend web | Website responsif *mobile-first* | Ditetapkan (P 3.7); framework `[TBD]` |
| Backend dan database | `[TBD — belum ditentukan di proposal]` | TBD |
| Payment gateway | QRIS, virtual account, dompet digital; penyedia `[TBD]` | TBD (P 1.3) |
| Pesan | WhatsApp. **Tahap 1:** WhatsApp Business auto-reply/FAQ + admin 07.00–21.00 WIB. **Tahap 2:** BOT 24 jam via API bila volume terbukti. Biaya `[TBD]` | TBD (P Tabel 8; T-08) |
| Pencarian dan peta | Google Search Console, Google Maps profil bisnis | Ditetapkan (P 3.3) |
| Hosting dan domain | Domain 1 tahun, hosting 6 bulan | Ditetapkan (P 3.1a); penyedia `[TBD]` |
| Pengembang | Opsi: (a) pihak ketiga (P 3.3), (b) tim sendiri, (c) platform siap pakai. Pos jasa di RAB sudah di batas 15% (P 4.2) | `[TBD — OI-8]` |

---

## A3. Komponen dan Tanggung Jawab

| Komponen | Tanggung jawab | FR terkait |
|---|---|---|
| Website publik | Katalog, ketersediaan, kalkulator, pemesanan, akun, rating, panduan rute | FR-01–05, 10, 12, 14 |
| Mesin harga dan diskon | Menerapkan BR-01 sampai BR-06 secara deterministik | FR-03, 09 |
| Modul ketersediaan | Mencegah pemesanan ganda pada kendaraan dan tanggal yang sama | FR-02 |
| Modul identitas | Menyimpan KTP/SIM, alur verifikasi admin | FR-06 |
| Modul pembayaran | Membuat tagihan, menerima *webhook* gateway, menyinkronkan status | FR-07 |
| Modul notifikasi | E-voucher dan panduan rute via WhatsApp | FR-08, 16 |
| Panel admin (minimal di Tahap 1) | Verifikasi, status pesanan, inventaris, penugasan, input serah terima, ekspor rekap, moderasi | FR-17, 18 |
| Modul rekonsiliasi (ekspor spreadsheet di Tahap 1, modul di Tahap 2) | Bagi hasil mitra (porsi sebagai parameter), imbalan referral, komisi eksternal, biaya gateway | FR-19 |
| Modul kebijakan dan deposit | Syarat sewa, pembatalan/refund, deposit refundable, denda | FR-07, 21 (BR-13 s.d. 18) |
| Modul privasi | Persetujuan data, masking, log akses, penghapusan sesuai retensi | FR-22, NFR-08 s.d. 10 |

---

## A4. Model Data (usulan awal)

Entitas dasar dari P 3.2 (kendaraan, tarif, pemesanan, pembayaran, pelanggan/member, rating, kode referral) ditambah entitas yang dibutuhkan alur (ditandai *).

```mermaid
erDiagram
    MITRA ||--o{ KENDARAAN : memiliki
    KENDARAAN ||--o{ TARIF : memiliki
    PELANGGAN ||--o{ PEMESANAN : membuat
    KENDARAAN ||--o{ PEMESANAN : dipesan
    PEMESANAN ||--o{ PEMBAYARAN : dibayar
    PEMESANAN ||--o| DOKUMEN_IDENTITAS : melampirkan
    PEMESANAN ||--o{ SERAH_TERIMA : dicatat
    PEMESANAN ||--o| RATING : dinilai
    PEMESANAN }o--o| KODE_REFERRAL : memakai
    MITRA_REFERRAL ||--o{ KODE_REFERRAL : memiliki
    PEMESANAN ||--o{ LAYANAN_EKSTERNAL : menambah
    PEMESANAN ||--o{ PAYOUT_ITEM : menghasilkan
    PEMESANAN ||--o{ DEPOSIT : menjamin
    PEMESANAN ||--o{ KASUS : memiliki
    PARAMETER_BAGI_HASIL ||--o{ PAYOUT_ITEM : dipakai

    MITRA { string id string nama string rekening }
    KENDARAAN { string id string jenis string nopol string status }
    TARIF { string id string skema int tarif_hari }
    PELANGGAN { string id string nama string tingkat_member }
    PEMESANAN { string id date tgl_pinjam date tgl_kembali string skema int total string status }
    PEMBAYARAN { string id int jumlah string status string ref_gateway }
    DOKUMEN_IDENTITAS { string id string jenis string status_verifikasi }
    SERAH_TERIMA { string id string tipe string kondisi string foto }
    RATING { string id int skor_kendaraan int skor_layanan int skor_sopir string moderasi }
    KODE_REFERRAL { string kode string pemilik_tipe }
    MITRA_REFERRAL { string id string nama string tipe }
    LAYANAN_EKSTERNAL { string id string jenis int nilai }
    PAYOUT_ITEM { string id string penerima int jumlah string periode }
    DEPOSIT { string id int jumlah string status string ref_gateway }
    KASUS { string id string jenis string status string catatan }
    PARAMETER_BAGI_HASIL { string id float porsi_mitra float porsi_usaha date berlaku_mulai }
```

Entitas `MITRA`, `DOKUMEN_IDENTITAS`, `SERAH_TERIMA`, `MITRA_REFERRAL`, `LAYANAN_EKSTERNAL`, `PAYOUT_ITEM`, `DEPOSIT`, `KASUS`, `PARAMETER_BAGI_HASIL` adalah tambahan usulan. `PARAMETER_BAGI_HASIL` membuat porsi mitra/usaha dapat diubah tanpa mengubah kode (T-02).

---

## A5. Status Pesanan

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> MenungguVerifikasi: unggah identitas
    MenungguVerifikasi --> DokumenDitolak: dokumen tidak valid
    DokumenDitolak --> MenungguVerifikasi: unggah ulang
    MenungguVerifikasi --> MenungguPembayaran: dokumen valid
    MenungguPembayaran --> Kedaluwarsa: batas waktu lewat
    MenungguPembayaran --> Dibayar: webhook berhasil
    Dibayar --> Dikonfirmasi: e-voucher terkirim
    Dikonfirmasi --> Berjalan: serah terima
    Berjalan --> Berjalan: perpanjang sewa
    Berjalan --> Selesai: pengembalian diperiksa
    Selesai --> [*]
    Dikonfirmasi --> Dibatalkan: pembatalan (BR-13)
    Dibatalkan --> Direfund: refund via gateway
    Direfund --> [*]
    Kedaluwarsa --> [*]
```

Keputusan v0.2: urutan **verifikasi dulu, bayar kemudian**. Alasan: menghindari refund atas pesanan dengan dokumen tidak valid; selaras dengan P 3.2 dan P Tabel 5. Redaksi P Tabel 7 ("Pembayaran dan verifikasi") perlu disesuaikan (lihat `perubahan-v0.2.md`).

---

## A6. Sequence Diagram End-to-End

### S0 — Gambaran end-to-end (penemuan sampai penyelesaian bulanan)

```mermaid
sequenceDiagram
    autonumber
    actor W as Wisatawan
    participant G as Google Search dan Maps
    participant WEB as Website
    participant SYS as Backend
    actor ADM as Admin
    participant PG as Payment Gateway
    participant WA as WhatsApp BOT
    actor LAP as Tenaga Lapangan / Sopir
    actor MIT as Mitra Pemilik Kendaraan

    rect rgb(235, 245, 255)
    Note over W,SYS: Fase 1 - Penemuan dan evaluasi
    W->>G: Cari rental motor Danau Toba
    G-->>W: Hasil pencarian dan profil Maps
    W->>WEB: Buka katalog armada
    WEB->>SYS: Ambil armada, tarif, ketersediaan
    SYS-->>WEB: Daftar armada
    end

    rect rgb(240, 255, 240)
    Note over W,ADM: Fase 2 - Pemesanan dan verifikasi
    W->>WEB: Pilih kendaraan, tanggal, skema
    WEB->>SYS: Hitung biaya
    SYS-->>WEB: Total biaya
    W->>WEB: Unggah KTP dan SIM
    WEB->>SYS: Simpan dokumen
    SYS->>ADM: Notifikasi verifikasi
    ADM->>SYS: Setujui dokumen
    end

    rect rgb(255, 250, 235)
    Note over W,WA: Fase 3 - Pembayaran dan konfirmasi
    SYS->>PG: Buat tagihan
    PG-->>W: Halaman pembayaran QRIS / VA / dompet digital
    W->>PG: Bayar penuh
    PG-->>SYS: Webhook pembayaran berhasil
    SYS->>WA: Kirim e-voucher dan panduan rute
    WA-->>W: Konfirmasi pesanan
    end

    rect rgb(255, 240, 240)
    Note over W,LAP: Fase 4 - Serah terima, sewa, pengembalian
    LAP->>W: Serah terima di titik temu
    LAP->>SYS: Formulir dan foto kondisi awal
    W->>LAP: Kembalikan kendaraan
    LAP->>SYS: Formulir dan foto kondisi akhir
    SYS->>WA: Kirim tautan rating
    W->>WEB: Isi rating 1 sampai 5
    end

    rect rgb(245, 240, 255)
    Note over SYS,MIT: Fase 5 - Penyelesaian bulanan
    SYS->>SYS: Rekonsiliasi gateway vs pesanan
    SYS->>ADM: Laporan bagi hasil dan imbalan
    ADM->>MIT: Transfer bagian mitra
    end
```

### S1 — Pemesanan, verifikasi, dan pembayaran (dengan jalur gagal)

```mermaid
sequenceDiagram
    autonumber
    actor W as Wisatawan
    participant WEB as Website
    participant SYS as Backend
    participant ENG as Mesin Harga dan Diskon
    participant ST as Penyimpanan Dokumen
    actor ADM as Admin
    participant PG as Payment Gateway
    participant WA as WhatsApp BOT

    W->>WEB: Pilih kendaraan, tanggal pinjam, tanggal kembali, skema
    WEB->>SYS: Cek ketersediaan
    alt Kendaraan sudah terisi
        SYS-->>WEB: Tidak tersedia
        WEB-->>W: Tampilkan alternatif
    else Tersedia
        SYS-->>WEB: Tersedia
        WEB->>ENG: Hitung biaya (hari x tarif + sopir)
        Note right of ENG: Pilih satu diskon terbesar, atas tarif kendaraan saja
        ENG-->>WEB: Total biaya dan rincian diskon
        WEB-->>W: Tampilkan total otomatis
    end

    opt Ada kode referral atau kode pengguna baru
        W->>WEB: Masukkan kode
        WEB->>SYS: Validasi kode
        SYS-->>WEB: Valid atau tidak
    end

    W->>WEB: Unggah KTP dan SIM
    WEB->>SYS: Buat pesanan status MenungguVerifikasi
    SYS->>ST: Simpan dokumen terenkripsi
    SYS->>ADM: Notifikasi verifikasi
    alt Dokumen tidak valid
        ADM->>SYS: Tolak dengan alasan
        SYS->>WA: Minta unggah ulang
        WA-->>W: Pesan penolakan
    else Dokumen valid (maks 2 jam jam layanan)
        ADM->>SYS: Setujui
        SYS->>PG: Buat tagihan (sewa + deposit refundable, batas waktu)
        PG-->>SYS: Referensi tagihan
        SYS-->>WEB: Arahkan ke pembayaran
        W->>PG: Bayar
        alt Pembayaran berhasil
            PG-->>SYS: Webhook berhasil
            SYS->>SYS: Status Dibayar lalu Dikonfirmasi, kunci ketersediaan
            SYS->>WA: Kirim e-voucher dan panduan rute
            WA-->>W: Konfirmasi
        else Gagal atau kedaluwarsa
            PG-->>SYS: Webhook gagal atau kedaluwarsa
            SYS->>SYS: Lepas kunci sementara, status Kedaluwarsa
            SYS->>WA: Informasikan dan tawarkan ulang
        end
    end
```

### S2 — Serah terima, masa sewa, pengembalian, dan rating

```mermaid
sequenceDiagram
    autonumber
    actor W as Wisatawan
    actor LAP as Tenaga Lapangan / Sopir
    participant SYS as Backend
    participant WA as WhatsApp BOT
    actor ADM as Admin

    SYS->>LAP: Penugasan: titik temu, waktu, e-voucher
    LAP->>W: Bertemu di penginapan, pelabuhan, atau terminal
    W->>LAP: Tunjukkan e-voucher
    LAP->>SYS: Cocokkan e-voucher
    SYS-->>LAP: Valid
    LAP->>LAP: Periksa mesin, rem, ban, lampu, surat, perlengkapan, kebersihan
    LAP->>SYS: Simpan formulir dan foto kondisi awal
    LAP->>W: Serahkan kunci, helm SNI, jas hujan, P3K
    SYS->>SYS: Status Berjalan

    alt Ada kendala selama sewa
        W->>WA: Laporkan kendala
        WA->>SYS: Catat tiket
        alt Jam admin 07.00 sampai 21.00 WIB
            SYS->>ADM: Eskalasi (target respons 15 menit)
        else Di luar jam
            SYS->>LAP: Alihkan ke nomor darurat lapangan
        end
    end

    W->>LAP: Kembalikan kendaraan
    LAP->>LAP: Periksa ulang kondisi
    LAP->>SYS: Simpan formulir dan foto kondisi akhir
    alt Ada kerusakan atau keterlambatan
        SYS->>ADM: Buka kasus (BR-14, BR-15)
        ADM->>SYS: Putuskan potongan deposit (nilai TBD)
    end
    SYS->>SYS: Status Selesai, hitung tingkat member
    SYS->>SYS: Kembalikan deposit sisa via gateway (BR-17)
    SYS->>WA: Kirim tautan rating
    W->>SYS: Beri rating kendaraan, layanan, sopir
    alt Rating 3 atau kurang
        SYS->>ADM: Tindak lanjut maksimal 24 jam
    end
    SYS->>WA: Kirim kode diskon sesuai tingkat member
```

### S3 — Perpanjang sewa

```mermaid
sequenceDiagram
    autonumber
    actor W as Wisatawan
    participant WEB as Website
    participant SYS as Backend
    participant PG as Payment Gateway
    participant WA as WhatsApp BOT

    W->>WEB: Tekan perpanjang sewa di akun
    WEB->>SYS: Cek ketersediaan hari tambahan
    alt Kendaraan sudah dipesan orang lain
        SYS-->>WEB: Tidak bisa diperpanjang
        WEB-->>W: Tawarkan kendaraan serupa atau hubungi admin
    else Masih tersedia
        SYS->>SYS: Hitung tagihan tambahan (BR-01 sampai BR-06)
        SYS->>PG: Buat tagihan tambahan
        W->>PG: Bayar
        PG-->>SYS: Webhook berhasil
        SYS->>SYS: Perbarui tanggal kembali
        SYS->>WA: Kirim e-voucher revisi
        WA-->>W: Konfirmasi perpanjangan
    end
```

### S4 — Rekonsiliasi dan penyelesaian bulanan

```mermaid
sequenceDiagram
    autonumber
    actor KEU as Staf Keuangan
    participant SYS as Backend
    participant PG as Payment Gateway
    actor MIT as Mitra Pemilik Kendaraan
    actor REF as Mitra Referral
    actor SOP as Sopir

    KEU->>SYS: Mulai rekonsiliasi periode bulanan
    SYS->>PG: Ambil laporan settlement
    PG-->>SYS: Daftar transaksi dan biaya gateway
    SYS->>SYS: Cocokkan dengan pesanan Selesai
    alt Ada selisih
        SYS->>KEU: Daftar pesanan tidak cocok
        KEU->>SYS: Resolusi manual
    end
    SYS->>SYS: Hitung per pesanan
    Note over SYS: Mitra 30 persen dari tarif normal. Upah sopir diteruskan penuh. Komisi usaha dikurangi diskon, biaya gateway, imbalan referral. Komisi eksternal 10 persen.
    SYS-->>KEU: Laporan bagi hasil dan komisi bersih
    KEU->>MIT: Transfer bagian mitra
    KEU->>SOP: Transfer upah sopir
    KEU->>REF: Transfer imbalan 10 persen dari komisi usaha
    KEU->>SYS: Tandai periode ditutup
```

### S5 — Kolaborasi *content creator* dan pesanan rujukan (atribusi)

```mermaid
sequenceDiagram
    autonumber
    actor REF as Penginapan / Pemandu / Agen Travel
    actor W as Wisatawan
    participant WEB as Website
    participant SYS as Backend

    REF->>W: Bagikan brosur digital atau QR dengan kode referral
    W->>WEB: Buka tautan, kode terisi otomatis
    WEB->>SYS: Simpan atribusi ke sesi
    W->>WEB: Selesaikan pemesanan (alur S1)
    SYS->>SYS: Pesanan selesai, catat imbalan 10 persen dari komisi usaha
    SYS-->>REF: Imbalan masuk rekap bulanan (alur S4)
```

### S6 — Pembatalan dan refund (BR-13)

```mermaid
sequenceDiagram
    autonumber
    actor W as Wisatawan
    participant SYS as Backend
    participant PG as Payment Gateway
    participant WA as WhatsApp BOT
    actor ADM as Admin

    W->>SYS: Ajukan pembatalan (akun atau WhatsApp)
    SYS->>SYS: Evaluasi batas waktu pembatalan (nilai TBD)
    alt Dalam batas refund
        SYS->>PG: Minta refund (persentase sesuai BR-13)
        PG-->>SYS: Refund diproses
        SYS->>SYS: Status Dibatalkan lalu Direfund, lepas ketersediaan
        SYS->>WA: Konfirmasi pembatalan
        WA-->>W: Pesan konfirmasi
    else Di luar batas refund
        SYS->>ADM: Minta keputusan manual
        ADM->>SYS: Tetapkan refund sebagian atau tanpa refund
        SYS->>WA: Informasikan keputusan
    end
    opt Pembatalan oleh usaha
        SYS->>PG: Refund penuh
    end
```

---

## A7. Integrasi Eksternal

| Integrasi | Arah | Data | Catatan |
|---|---|---|---|
| Payment gateway | Dua arah | Tagihan, webhook status, laporan settlement | Uji sandbox lalu produksi (P 3.3); penyedia `[TBD]` |
| WhatsApp | Keluar (notifikasi) + masuk (support) | E-voucher, panduan rute, tautan rating, tiket | BOT 24 jam, admin 07.00–21.00 WIB; biaya `[TBD — T-08]` |
| Google Search Console / Maps | Konfigurasi | Sitemap, profil bisnis | P 3.3 |
| Layanan eksternal (pemandu, penginapan) | Pencatatan | Pesanan dan nilai layanan, komisi 10% | Tarif ditetapkan pihak eksternal (P Tabel 9) |

---

## A8. Keamanan dan Non-Fungsional Arsitektur

| Area | Rancangan |
|---|---|
| Data identitas | Persetujuan eksplisit, penyimpanan terenkripsi, masking, akses hanya admin berwenang dengan log, hapus/anonimkan setelah masa sewa + retensi `[TBD — perlu review legal/compliance: UU 27/2022]` (NFR-08 s.d. 10) |
| Pembayaran | Tidak menyimpan data kartu/rekening penyewa; status hanya dari webhook yang diverifikasi |
| Konsistensi | Penguncian ketersediaan sementara saat menunggu pembayaran, dilepas saat gagal/kedaluwarsa; idempoten terhadap webhook ganda |
| Ketersediaan dan kinerja | `[TBD — target belum ada]` |
| Audit | Jejak perubahan status pesanan, verifikasi, serah terima |
| Pencadangan | `[TBD]` |

---

## A9. Estimasi Ukuran dan Tahap (usulan awal, belum divalidasi)

| Komponen | Ukuran | Tahap |
|---|---|---|
| Katalog + ketersediaan + kalkulator | M | T1 |
| Pemesanan + unggah dan verifikasi identitas | M | T1 |
| Integrasi payment gateway + deposit + e-voucher semi-otomatis | M | T1 |
| Panel admin minimal + serah terima | M | T1 |
| SEO + syarat sewa + panduan rute sederhana | S | T1 |
| Mesin diskon, member, referral | M | T2 |
| Rating dan ulasan + moderasi | S | T2 |
| BOT WhatsApp otomatis | S–M | T2 |
| Modul rekonsiliasi dan bagi hasil | M | T2 (T1 ekspor spreadsheet) |
| **MVP (T1)** | **M–L** | |
| **Keseluruhan** | **L** | Pos jasa di RAB sudah di batas 15% — lihat OI-8 |

---

## A10. Risiko Teknis dan Item Terbuka

| # | Item | Terkait |
|---|---|---|
| 1 | Nilai angka kebijakan: refund, denda, deposit, klaim | OI-4 |
| 2 | Pemilihan tech stack dan pengembang | OI-8 |
| 3 | Jenis akun WhatsApp dan batasan BOT | OI-6 |
| 4 | Persyaratan gateway bagi pendaftar non-badan usaha | OI-2 |
| 5 | Kebijakan retensi dan hapus data identitas | OI-7 |
| 6 | Satuan sewa (hari kalender vs 24 jam) mempengaruhi mesin harga | OI-5 |
