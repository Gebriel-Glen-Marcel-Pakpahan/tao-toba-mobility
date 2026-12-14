import { env } from "@/lib/env";

export const metadata = {
  title: "Panduan Rute Wisata Danau Toba — Tao Toba Mobility",
};

const ROUTES = [
  {
    name: "Parapat — Ajibata — Tomok — Tuktuk Siadong",
    distance: "45 km (termasuk penyeberangan feri 45 menit)",
    unit: "Motor Matic 110-125cc atau MPV",
    highlights: "Pelabuhan Ajibata, Makam Raja Sidabutar, Pantai Tuktuk, kuliner lokal",
    embedUrl:
      "https://maps.google.com/maps?q=Tuktuk+Siadong,+Samosir,+Sumatera+Utara&t=&z=12&ie=UTF8&iwloc=&output=embed",
    directionsUrl:
      "https://www.google.com/maps/dir/Parapat,+Sumatera+Utara/Pelabuhan+Ajibata/Tomok,+Samosir/Tuktuk+Siadong,+Samosir",
  },
  {
    name: "Tuktuk — Pangururan — Bukit Holbung — Menara Pandang Tele",
    distance: "78 km (jalan menanjak dan berkelok)",
    unit: "Motor 125cc prima atau MPV dengan sopir lokal",
    highlights: "Pemandian Air Panas Pangururan, Jembatan Tano Ponggol, Bukit Holbung, Air Terjun Efrata",
    embedUrl:
      "https://maps.google.com/maps?q=Bukit+Holbung+Samosir,+Sumatera+Utara&t=&z=12&ie=UTF8&iwloc=&output=embed",
    directionsUrl:
      "https://www.google.com/maps/dir/Tuktuk+Siadong,+Samosir/Pangururan,+Samosir/Bukit+Holbung+Samosir/Menara+Pandang+Tele",
  },
  {
    name: "Parapat — Balige — Pantai Lumban Bulbul — Bukit Tarabunga",
    distance: "62 km (jalur lintas timur Danau Toba)",
    unit: "MPV keluarga atau Motor Matic",
    highlights: "Museum TB Silalahi, Pantai Pasir Putih Bulbul, matahari terbenam Bukit Tarabunga",
    embedUrl:
      "https://maps.google.com/maps?q=Pantai+Lumban+Bulbul+Balige,+Toba,+Sumatera+Utara&t=&z=12&ie=UTF8&iwloc=&output=embed",
    directionsUrl:
      "https://www.google.com/maps/dir/Parapat,+Sumatera+Utara/Balige,+Toba/Pantai+Lumban+Bulbul+Balige/Bukit+Tarabunga+Balige",
  },
];

export default function PanduanRutePage() {
  return (
    <div className="container" style={{ padding: "28px 16px 64px" }}>
      <div className="glass-panel" style={{ padding: "22px", marginBottom: "18px" }}>
        <h1 style={{ fontSize: "1.55rem", fontWeight: 800 }}>Panduan Rute Wisata Danau Toba</h1>
        <p style={{ marginTop: "6px", color: "var(--ink-secondary)", fontSize: "0.94rem" }}>
          Rute populer lengkap dengan peta interaktif &amp; navigasi Google Maps yang aman dilalui armada motor matic dan MPV mitra lokal kami.
        </p>
        <div
          style={{
            marginTop: "14px",
            display: "flex",
            gap: "10px",
            flexWrap: "wrap",
          }}
        >
          <a
            href={`https://wa.me/${env.waAdminNumber()}`}
            target="_blank"
            rel="noreferrer"
            className="cta-btn"
            style={{ display: "inline-flex", alignItems: "center" }}
          >
            WhatsApp Admin: +{env.waAdminNumber()} (07.00–21.00 WIB)
          </a>
          <a
            href={`tel:+${env.emergencyNumber()}`}
            className="danger-btn"
            style={{ display: "inline-flex", alignItems: "center", minHeight: "44px" }}
          >
            Darurat Lapangan 24 Jam: +{env.emergencyNumber()}
          </a>
        </div>
      </div>

      <div style={{ display: "grid", gap: "18px" }}>
        {ROUTES.map((r, idx) => (
          <section key={r.name} className="glass-panel-light" style={{ padding: "20px", display: "grid", gap: "12px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px", flexWrap: "wrap" }}>
              <div>
                <div style={{ fontSize: "0.75rem", fontWeight: 800, color: "#0e8fa6", letterSpacing: "0.05em" }}>
                  RUTE #{idx + 1}
                </div>
                <h2 style={{ fontSize: "1.14rem", fontWeight: 800, marginTop: "2px" }}>{r.name}</h2>
                <p style={{ fontSize: "0.86rem", color: "#0f766e", fontWeight: 700, marginTop: "4px" }}>
                  Jarak: {r.distance} &middot; Rekomendasi: {r.unit}
                </p>
              </div>
              <a
                href={r.directionsUrl}
                target="_blank"
                rel="noreferrer"
                className="cta-btn"
                style={{ display: "inline-flex", alignItems: "center", whiteSpace: "nowrap" }}
              >
                Buka di Google Maps ↗
              </a>
            </div>

            <p style={{ fontSize: "0.92rem", color: "#1e293b", lineHeight: 1.55 }}>
              <strong>Titik singgah:</strong> {r.highlights}.
            </p>

            <div
              style={{
                borderRadius: "16px",
                overflow: "hidden",
                border: "1px solid rgba(255, 255, 255, 0.72)",
                boxShadow: "0 10px 24px rgba(7, 30, 52, 0.14)",
                height: "280px",
                background: "#e2e8f0",
              }}
            >
              <iframe
                title={`Peta Google Maps ${r.name}`}
                src={r.embedUrl}
                width="100%"
                height="280"
                style={{ border: 0, display: "block" }}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
