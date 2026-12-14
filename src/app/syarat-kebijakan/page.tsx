import { env } from "@/lib/env";

export const metadata = {
  title: "Syarat Sewa & Kebijakan Privasi — Tao Toba Mobility",
};

export default function SyaratKebijakanPage() {
  return (
    <div className="container" style={{ padding: "28px 16px 64px" }}>
      <article className="glass-panel-light" style={{ padding: "24px", maxWidth: "820px", margin: "0 auto" }}>
        <h1 style={{ fontSize: "1.6rem", fontWeight: 800, marginBottom: "8px" }}>
          Syarat Sewa &amp; Kebijakan Privasi
        </h1>
        <p style={{ color: "#475569", marginBottom: "20px", fontSize: "0.9rem" }}>
          Versi kebijakan: {env.policyVersion()} (DRAFT-LEGAL, sesuai PRD BR-13 s.d. BR-18 &amp; UU No. 27 Tahun 2022).
        </p>

        <section style={{ marginBottom: "18px" }}>
          <h2 style={{ fontSize: "1.1rem", fontWeight: 700, marginBottom: "6px" }}>
            1. Verifikasi Identitas &amp; Privasi Data (UU PDP 27/2022)
          </h2>
          <p style={{ lineHeight: 1.6, fontSize: "0.94rem" }}>
            Usaha tidak menahan KTP atau SIM asli penyewa (BR-17). Foto KTP (dan SIM C/A untuk lepas kunci)
            diunggah terenkripsi AES-256-GCM, NIK disamarkan, hanya diakses admin berwenang dengan jejak audit,
            dan dihapus otomatis 30 hari setelah pesanan selesai tanpa kasus terbuka.
          </p>
        </section>

        <section style={{ marginBottom: "18px" }}>
          <h2 style={{ fontSize: "1.1rem", fontWeight: 700, marginBottom: "6px" }}>
            2. Pembatalan &amp; Pengembalian Dana (BR-13)
          </h2>
          <ul style={{ paddingLeft: "20px", lineHeight: 1.7, fontSize: "0.94rem" }}>
            <li>Batal &gt;= 48 jam sebelum jam ambil: refund sewa 100% + deposit 100%.</li>
            <li>Batal 24 sampai &lt; 48 jam sebelum jam ambil: refund sewa 50% + deposit 100%.</li>
            <li>Batal &lt; 24 jam atau tidak hadir &gt; 120 menit (no-show): refund sewa 0% + deposit 100%.</li>
            <li>Batal oleh usaha: refund sewa 100% + deposit 100%.</li>
          </ul>
        </section>

        <section style={{ marginBottom: "18px" }}>
          <h2 style={{ fontSize: "1.1rem", fontWeight: 700, marginBottom: "6px" }}>
            3. Deposit, Keterlambatan, Kerusakan &amp; BBM (BR-14 s.d. BR-18)
          </h2>
          <ul style={{ paddingLeft: "20px", lineHeight: 1.7, fontSize: "0.94rem" }}>
            <li>Deposit refundable dibayar bersama tagihan (Motor Rp300.000, MPV Rp1.000.000) dan dikembalikan via payment gateway maksimal 3 hari kerja setelah pengembalian tanpa kerusakan.</li>
            <li>Toleransi keterlambatan pengembalian 60 menit; lewat batas tersebut kasus keterlambatan dibuka.</li>
            <li>Kondisi awal dan akhir dibandingkan lewat 6 foto serah terima. Penyewa bertanggung jawab atas kerusakan di luar keausan wajar.</li>
            <li>BBM ditanggung penyewa dan dikembalikan pada level minimal setara saat serah terima.</li>
          </ul>
        </section>
      </article>
    </div>
  );
}
