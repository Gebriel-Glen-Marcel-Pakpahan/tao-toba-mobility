import React from "react";
import {
  AbsoluteFill,
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { BrowserZoomStage, MotionCallout, TobaBackdrop } from "../components/MotionWidgets";

const FONT = "Segoe UI, sans-serif";

const FLEET_CARDS = [
  { name: "Honda Vario 125 ISS", price: "Rp100rb / hari", img: "images/motor-vario-iss.webp" },
  { name: "Honda Scoopy Prestige", price: "Rp100rb / hari", img: "images/motor-scoopy-prestige.webp" },
  { name: "Toyota Avanza 1.5 G", price: "Rp400rb / hari", img: "images/mpv-avanza-g.webp" },
  { name: "Toyota Innova Zenix G", price: "Rp400rb / hari", img: "images/mpv-innova-zenix.webp" },
];

export const IntroScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const cardSpring = spring({ frame, fps, config: { damping: 14, stiffness: 110 } });
  const titleSpring = spring({ frame: Math.max(0, frame - 8), fps, config: { damping: 14, stiffness: 120 } });
  const badgeSpring = spring({ frame: Math.max(0, frame - 22), fps, config: { damping: 15, stiffness: 130 } });

  return (
    <AbsoluteFill>
      <TobaBackdrop variant="vivid" />
      <AbsoluteFill
        style={{
          background: "linear-gradient(155deg, rgba(255,255,255,0.82) 0%, rgba(235,246,255,0.72) 100%)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "80px 72px 96px",
          fontFamily: FONT,
          opacity: cardSpring,
        }}
      >
        <Img
          src={staticFile("images/logo.jpeg")}
          style={{
            width: 120,
            height: 120,
            borderRadius: 999,
            objectFit: "cover",
            boxShadow: "0 14px 34px rgba(0,122,255,0.24)",
            scale: String(titleSpring),
          }}
        />
        <div
          style={{
            marginTop: 18,
            padding: "8px 24px",
            borderRadius: 999,
            background: "rgba(0,122,255,0.14)",
            color: "#0062d6",
            fontSize: 19,
            fontWeight: 800,
            opacity: titleSpring,
          }}
        >
          HORAS! SEWA KENDARAAN RESMI DANAU TOBA
        </div>
        <h1
          style={{
            margin: "12px 0 6px",
            fontSize: 78,
            fontWeight: 900,
            color: "#0f172a",
            letterSpacing: "-0.02em",
            translate: `0px ${interpolate(titleSpring, [0, 1], [28, 0])}px`,
            opacity: titleSpring,
          }}
        >
          TAO TOBA MOBILITY
        </h1>
        <div style={{ fontSize: 30, fontWeight: 700, color: "#334155", opacity: badgeSpring }}>
          Pesan Lewat Website • Harga Jelas dari Awal • KTP Asli Tidak Ditahan
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(4, 1fr)",
            gap: 24,
            width: "100%",
            marginTop: 34,
          }}
        >
          {FLEET_CARDS.map((item, idx) => {
            const sp = spring({
              frame: Math.max(0, frame - (32 + idx * 10)),
              fps,
              config: { damping: 14, stiffness: 120 },
            });
            const floatY = Math.sin((frame + idx * 20) * 0.06) * 6;
            return (
              <div
                key={item.name}
                style={{
                  borderRadius: 24,
                  background: "rgba(255,255,255,0.95)",
                  border: "1.5px solid rgba(255,255,255,1)",
                  boxShadow: "0 16px 36px rgba(15,39,68,0.14)",
                  padding: 16,
                  opacity: sp,
                  scale: String(interpolate(sp, [0, 1], [0.88, 1])),
                  translate: `0px ${floatY}px`,
                }}
              >
                <Img
                  src={staticFile(item.img)}
                  style={{ width: "100%", height: 185, objectFit: "cover", borderRadius: 16 }}
                />
                <div style={{ marginTop: 12, fontSize: 21, fontWeight: 800, color: "#0f172a" }}>
                  {item.name}
                </div>
                <div style={{ marginTop: 4, fontSize: 19, fontWeight: 800, color: "#007aff" }}>
                  {item.price}
                </div>
              </div>
            );
          })}
        </div>

        <div
          style={{
            marginTop: 30,
            padding: "14px 36px",
            borderRadius: 999,
            background: "#007aff",
            color: "#ffffff",
            fontSize: 24,
            fontWeight: 800,
            boxShadow: "0 12px 30px rgba(0,122,255,0.32)",
            opacity: badgeSpring,
          }}
        >
          Website Resmi: https://tao-toba-mobility.vercel.app
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export const CatalogScene: React.FC = () => {
  return (
    <AbsoluteFill>
      <BrowserZoomStage
        videoSrc="recordings/rec_01_catalog.mp4"
        playbackRate={0.7}
        zoomKeyframes={[
          { sec: 0, scale: 1.0, originX: 50, originY: 30 },
          { sec: 6, scale: 1.14, originX: 48, originY: 35 },
          { sec: 13, scale: 1.15, originX: 46, originY: 50 },
          { sec: 19.5, scale: 1.0, originX: 50, originY: 50 },
          { sec: 28, scale: 1.0, originX: 50, originY: 50 },
          { sec: 34, scale: 1.08, originX: 50, originY: 55 },
          { sec: 39.5, scale: 1.0, originX: 50, originY: 50 },
        ]}
      />
      <MotionCallout
        badge="FITUR 1 • PILIH KENDARAAN"
        title="Pilih Motor Matic atau Mobil Keluarga"
        desc="Tinggal pilih motor Rp100rb/hari atau mobil MPV 7 kursi, lalu atur mau sewa 1 sampai 5 hari."
        x={1450}
        y={86}
        startSec={2}
        endSec={15}
      />
      <MotionCallout
        badge="BEBAS PILIH CARA SEWA"
        title="Bawa Sendiri atau Pakai Sopir Lokal"
        desc="Untuk mobil MPV bisa pilih lepas kunci atau pakai sopir lokal. Total biayanya langsung dihitung otomatis!"
        x={36}
        y={740}
        accent="#0e8fa6"
        startSec={15.5}
        endSec={27}
      />
      <MotionCallout
        badge="INFO LENGKAP & JELAS"
        title="Cek Detail Fasilitas & Tanya Jawab"
        desc="Sudah termasuk 2 helm SNI dan jas hujan untuk motor, plus jawaban pertanyaan yang sering ditanyakan."
        x={1440}
        y={740}
        accent="#16a34a"
        startSec={28}
        endSec={38.5}
      />
    </AbsoluteFill>
  );
};

export const BookingScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const sec = frame / fps;
  const showStep3Panel = sec >= 21.5;

  const panelSpring = spring({
    frame: Math.max(0, frame - Math.round(21.5 * fps)),
    fps,
    config: { damping: 14, stiffness: 120 },
  });

  return (
    <AbsoluteFill>
      {!showStep3Panel && (
        <BrowserZoomStage
          videoSrc="recordings/rec_02_booking.mp4"
          playbackRate={0.78}
          zoomKeyframes={[
            { sec: 0, scale: 1.0, originX: 50, originY: 50 },
            { sec: 5, scale: 1.12, originX: 50, originY: 50 },
            { sec: 12, scale: 1.14, originX: 50, originY: 45 },
            { sec: 18, scale: 1.0, originX: 50, originY: 50 },
          ]}
        />
      )}

      <MotionCallout
        badge="CARA PESAN • MUDAH & CEPAT"
        title="Isi Formulir Pemesanan di Website"
        desc="Pilih tanggal, bebas atur jam ambil 24 jam, lalu klik Hitung Total untuk melihat rincian sewa dan uang jaminan."
        x={1450}
        y={86}
        startSec={1.5}
        endSec={20.5}
      />

      {showStep3Panel && (
        <AbsoluteFill>
          <TobaBackdrop />
          <AbsoluteFill
            style={{
              background: "rgba(255,255,255,0.88)",
              padding: "84px 72px 98px",
              fontFamily: FONT,
              opacity: panelSpring,
              display: "grid",
              gridTemplateColumns: "1.08fr 0.92fr",
              gap: 36,
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
              <div>
                <div
                  style={{
                    display: "inline-block",
                    padding: "8px 20px",
                    borderRadius: 999,
                    background: "rgba(22,163,74,0.14)",
                    color: "#065f46",
                    fontSize: 17,
                    fontWeight: 800,
                  }}
                >
                  AMAN & NYAMAN • KTP ASLI TIDAK DITAHAN
                </div>
                <h2 style={{ fontSize: 48, fontWeight: 900, color: "#0f172a", margin: "14px 0 10px" }}>
                  Cukup Kirim Foto KTP & SIM Lewat HP!
                </h2>
                <p style={{ fontSize: 23, color: "#334155", lineHeight: 1.45 }}>
                  Kamu gak perlu titip KTP atau SIM asli selama jalan-jalan. Data pribadimu dijaga aman dan kartu aslimu tetap kamu pegang di dompet.
                </p>
              </div>

              <div
                style={{
                  padding: "18px 22px",
                  borderRadius: 18,
                  background: "rgba(0,122,255,0.1)",
                  border: "1.5px solid rgba(0,122,255,0.25)",
                  color: "#0062d6",
                  fontSize: 19,
                  fontWeight: 700,
                }}
              >
                Saat serah terima kendaraan, petugas cukup mencocokkan Tiket Digital QR dengan kartu identitas aslimu.
              </div>

              <div style={{ display: "grid", gap: 16 }}>
                {[
                  { label: "Foto KTP Penyewa", sub: "Dikirim lewat HP, data dijaga aman", delay: 22.5 },
                  { label: "Foto SIM C / SIM A Aktif", sub: "Cek masa berlaku agar perjalanan lancar", delay: 24.5 },
                ].map((doc) => {
                  const ok = sec >= doc.delay;
                  return (
                    <div
                      key={doc.label}
                      style={{
                        padding: "22px 26px",
                        borderRadius: 22,
                        background: ok ? "rgba(240,253,244,0.98)" : "rgba(241,245,249,0.92)",
                        border: ok ? "2px solid #16a34a" : "1.5px solid rgba(148,163,184,0.4)",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 25, fontWeight: 800, color: "#0f172a" }}>{doc.label}</div>
                        <div style={{ fontSize: 18, color: "#475569", marginTop: 4 }}>{doc.sub}</div>
                      </div>
                      <span
                        style={{
                          padding: "9px 20px",
                          borderRadius: 999,
                          background: ok ? "#16a34a" : "#007aff",
                          color: "#fff",
                          fontSize: 16,
                          fontWeight: 800,
                        }}
                      >
                        {ok ? "SUDAH TERKIRIM" : "MENGIRIM..."}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div
              style={{
                borderRadius: 28,
                background: "rgba(241,245,249,0.92)",
                padding: "32px 34px",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
              }}
            >
              <div>
                <div style={{ fontSize: 32, fontWeight: 900, color: "#0f172a" }}>
                  Pengecekan 7 Bagian Penting
                </div>
                <div style={{ fontSize: 19, color: "#475569", marginTop: 6 }}>
                  Semua kendaraan dicek dulu biar kuat di tanjakan Danau Toba:
                </div>
              </div>
              <div style={{ display: "grid", gap: 12 }}>
                {[
                  "1. Mesin sehat & kuat di jalan menanjak",
                  "2. Rem depan dan belakang pakem",
                  "3. Ban tebal & tekanan angin pas",
                  "4. Lampu utama, sein, dan klakson menyala",
                  "5. STNK & surat kendaraan lengkap aktif",
                  "6. Bonus 2 Helm SNI, Jas Hujan & Kunci Ganda",
                  "7. Kendaraan bersih & difoto sebelum jalan",
                ].map((item, idx) => {
                  const sp = spring({
                    frame: Math.max(0, frame - Math.round((22.2 + idx * 0.45) * fps)),
                    fps,
                    config: { damping: 16, stiffness: 140 },
                  });
                  return (
                    <div
                      key={item}
                      style={{
                        padding: "13px 18px",
                        borderRadius: 14,
                        background: "#ffffff",
                        fontSize: 20,
                        fontWeight: 700,
                        color: "#0f172a",
                        opacity: sp,
                        translate: `${interpolate(sp, [0, 1], [24, 0])}px 0px`,
                      }}
                    >
                      <span style={{ color: "#16a34a", marginRight: 10 }}>[SIAP]</span>
                      {item}
                    </div>
                  );
                })}
              </div>
            </div>
          </AbsoluteFill>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};

export const JadwalScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const sec = frame / fps;
  const showPoints = sec >= 18.5;

  const pointsSpring = spring({
    frame: Math.max(0, frame - Math.round(18.5 * fps)),
    fps,
    config: { damping: 14, stiffness: 120 },
  });

  return (
    <AbsoluteFill>
      <BrowserZoomStage
        videoSrc="recordings/rec_03_jadwal.mp4"
        playbackRate={0.65}
        zoomKeyframes={[
          { sec: 0, scale: 1.0, originX: 50, originY: 30 },
          { sec: 6, scale: 1.14, originX: 44, originY: 42 },
          { sec: 13, scale: 1.12, originX: 50, originY: 56 },
          { sec: 20, scale: 1.0, originX: 50, originY: 50 },
        ]}
      />
      <MotionCallout
        badge="FITUR 2 • KALENDER JADWAL"
        title="Cek Tanggal Kosong & Jadwal Servis"
        desc="Kelihatan jelas mana tanggal yang masih kosong, lagi dipakai, atau jadwal servis rutin biar gak bentrok!"
        x={1450}
        y={86}
        startSec={2}
        endSec={18}
      />

      {showPoints && (
        <div
          style={{
            position: "absolute",
            right: 36,
            top: 88,
            width: 560,
            borderRadius: 24,
            background: "rgba(15, 23, 42, 0.9)",
            border: "2px solid #007aff",
            boxShadow: "0 20px 50px rgba(15, 23, 42, 0.38)",
            padding: "24px 26px",
            color: "#ffffff",
            fontFamily: FONT,
            opacity: pointsSpring,
            scale: String(interpolate(pointsSpring, [0, 1], [0.92, 1])),
          }}
        >
          <div style={{ fontSize: 15, fontWeight: 800, color: "#38bdf8" }}>
            6 TITIK KETEMUAN STRATEGIS
          </div>
          <div style={{ fontSize: 28, fontWeight: 900, marginTop: 4, marginBottom: 14 }}>
            Kendaraan Diantar & Dijemput di Sini:
          </div>
          <div style={{ display: "grid", gap: 10 }}>
            {[
              "1. Pelabuhan Ajibata, Parapat",
              "2. Pelabuhan Tigaraja, Parapat",
              "3. Dermaga Tomok, Samosir",
              "4. Tuktuk Siadong, Samosir",
              "5. Pangururan, Samosir",
              "6. Balige, Toba",
            ].map((pt, idx) => {
              const p = spring({
                frame: Math.max(0, frame - Math.round((19 + idx * 0.45) * fps)),
                fps,
                config: { damping: 16, stiffness: 150 },
              });
              return (
                <div
                  key={pt}
                  style={{
                    padding: "11px 16px",
                    borderRadius: 14,
                    background: "rgba(255,255,255,0.12)",
                    fontSize: 19,
                    fontWeight: 700,
                    opacity: p,
                    translate: `${interpolate(p, [0, 1], [20, 0])}px 0px`,
                  }}
                >
                  {pt}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};

export const QrisVoucherScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const sec = frame / fps;

  const enter = spring({ frame, fps, config: { damping: 14, stiffness: 110 } });
  const dpActive = sec >= 8.5;
  const paid = sec >= 13.5;
  const scanY = 12 + ((Math.sin(frame * 0.14) + 1) / 2) * 216;
  const voucherSpring = spring({
    frame: Math.max(0, frame - Math.round(1.5 * fps)),
    fps,
    config: { damping: 14, stiffness: 120 },
  });

  return (
    <AbsoluteFill>
      <TobaBackdrop />
      <AbsoluteFill
        style={{
          background: "rgba(235, 245, 255, 0.72)",
          padding: "82px 64px 96px",
          display: "grid",
          gridTemplateColumns: "1.05fr 0.95fr",
          gap: 32,
          fontFamily: FONT,
          opacity: enter,
        }}
      >
        {/* Left: QRIS */}
        <div
          style={{
            borderRadius: 28,
            background: "rgba(255,255,255,0.95)",
            border: "2px solid rgba(255,255,255,1)",
            boxShadow: "0 20px 54px rgba(15,39,68,0.16)",
            padding: "32px 36px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, color: "#007aff" }}>
              FITUR 4 • BAYAR PRAKTIS PAKAI QRIS
            </div>
            <h2 style={{ fontSize: 40, fontWeight: 900, color: "#0f172a", margin: "6px 0 14px" }}>
              Bisa Bayar Lunas atau DP Setengahnya!
            </h2>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
              <div
                style={{
                  padding: 18,
                  borderRadius: 18,
                  background: dpActive ? "#f8fafc" : "rgba(0,122,255,0.1)",
                  border: dpActive ? "1.5px solid #cbd5e1" : "2.5px solid #007aff",
                }}
              >
                <div style={{ fontSize: 21, fontWeight: 800, color: "#0f172a" }}>Bayar Lunas + Jaminan</div>
                <div style={{ fontSize: 26, fontWeight: 900, color: "#007aff", marginTop: 4 }}>Rp500.000</div>
              </div>
              <div
                style={{
                  padding: 18,
                  borderRadius: 18,
                  background: dpActive ? "rgba(0,122,255,0.1)" : "#f8fafc",
                  border: dpActive ? "2.5px solid #007aff" : "1.5px solid #cbd5e1",
                }}
              >
                <div style={{ fontSize: 21, fontWeight: 800, color: "#0f172a" }}>DP 50% (Kunci Jadwal)</div>
                <div style={{ fontSize: 26, fontWeight: 900, color: "#007aff", marginTop: 4 }}>Rp100.000</div>
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 28, margin: "16px 0" }}>
            <div
              style={{
                position: "relative",
                width: 244,
                height: 244,
                borderRadius: 22,
                background: "#ffffff",
                border: "2px solid #cbd5e1",
                padding: 10,
                overflow: "hidden",
                flexShrink: 0,
              }}
            >
              <Img src={staticFile("images/qr_qris.png")} style={{ width: "100%", height: "100%" }} />
              {!paid && (
                <div
                  style={{
                    position: "absolute",
                    left: 8,
                    right: 8,
                    top: scanY,
                    height: 4,
                    borderRadius: 99,
                    background: "#007aff",
                    boxShadow: "0 0 14px #007aff",
                  }}
                />
              )}
            </div>
            <div>
              <div style={{ fontSize: 17, fontWeight: 700, color: "#475569" }}>
                Total Pembayaran Otomatis:
              </div>
              <div style={{ fontSize: 36, fontWeight: 900, color: "#0062d6", marginTop: 4 }}>
                {dpActive ? "Rp100.000 (DP)" : "Rp500.000"}
              </div>
              <div style={{ fontSize: 17, color: "#475569", marginTop: 8 }}>
                Tinggal scan pakai GoPay, OVO, DANA, ShopeePay, atau aplikasi bank apa aja.
              </div>
              <div
                style={{
                  marginTop: 14,
                  display: "inline-block",
                  padding: "10px 22px",
                  borderRadius: 999,
                  background: paid ? "#16a34a" : "#f59e0b",
                  color: "#ffffff",
                  fontSize: 17,
                  fontWeight: 800,
                }}
              >
                {paid ? "PEMBAYARAN BERHASIL!" : "SIAP DISCAN..."}
              </div>
            </div>
          </div>

          <div
            style={{
              padding: "16px 22px",
              borderRadius: 18,
              background: "rgba(22,163,74,0.14)",
              border: "1.5px solid rgba(22,163,74,0.45)",
              color: "#065f46",
              fontSize: 19,
              fontWeight: 800,
            }}
          >
            Uang Jaminan Pasti Balik 100% (Motor Rp300rb / Mobil Rp1jt kembali penuh saat unit pulang aman)
          </div>
        </div>

        {/* Right: E-Voucher QR */}
        <div
          style={{
            borderRadius: 28,
            background: "rgba(255,255,255,0.95)",
            border: "2px solid rgba(255,255,255,1)",
            boxShadow: "0 20px 54px rgba(15,39,68,0.16)",
            padding: "32px 36px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            opacity: voucherSpring,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <div style={{ fontSize: 16, fontWeight: 800, color: "#0e8fa6" }}>
                FITUR 5 • TIKET DIGITAL QR (E-VOUCHER)
              </div>
              <div style={{ fontSize: 42, fontWeight: 900, color: "#0f172a" }}>TTM-2026-0842</div>
            </div>
            <Img
              src={staticFile("images/logo.jpeg")}
              style={{ width: 66, height: 66, borderRadius: 999 }}
            />
          </div>

          <div style={{ display: "flex", justifyContent: "center", margin: "10px 0" }}>
            <div
              style={{
                padding: 18,
                borderRadius: 24,
                background: "#ffffff",
                border: "2px solid #e2e8f0",
                textAlign: "center",
              }}
            >
              <Img
                src={staticFile("images/qr_voucher.png")}
                style={{ width: 240, height: 240 }}
              />
              <div style={{ fontSize: 15, fontFamily: "Consolas, monospace", color: "#475569", marginTop: 8 }}>
                KODE TIKET: TTM-2026-0842
              </div>
            </div>
          </div>

          <div style={{ display: "grid", gap: 10, fontSize: 20, color: "#1e293b" }}>
            <div>
              <strong>Kendaraan:</strong> Honda Vario 125 ISS (BB 2102 TBM)
            </div>
            <div>
              <strong>Ketemuan di:</strong> Pelabuhan Ajibata, Parapat (09:00 WIB)
            </div>
            <div>
              <strong>Kegunaan:</strong> Tunjukkan kode QR ini saat ambil kunci, bisa simpan PDF & ada nomor darurat 24 jam!
            </div>
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export const PesananSyaratScene: React.FC = () => {
  return (
    <AbsoluteFill>
      <BrowserZoomStage
        videoSrc="recordings/rec_04_pesanan_syarat.mp4"
        playbackRate={0.68}
        zoomKeyframes={[
          { sec: 0, scale: 1.0, originX: 50, originY: 30 },
          { sec: 5, scale: 1.12, originX: 50, originY: 35 },
          { sec: 12, scale: 1.0, originX: 50, originY: 45 },
          { sec: 18, scale: 1.12, originX: 50, originY: 55 },
          { sec: 23, scale: 1.0, originX: 50, originY: 50 },
        ]}
      />
      <MotionCallout
        badge="FITUR 6 • PESANAN SAYA"
        title="Pantau Pesanan & Uang Jaminan"
        desc="Cek status pesananmu kapan saja, ajukan pengembalian kendaraan, dan pantau pengembalian uang jaminanmu."
        x={1450}
        y={86}
        startSec={1.5}
        endSec={11.5}
      />
      <MotionCallout
        badge="ATURAN SEWA YANG ADIL"
        title="Telat Gratis 1 Jam & Bisa Batal"
        desc="Ada kelonggaran telat 60 menit tanpa denda; batal 2 hari sebelumnya uang kembali penuh 100%!"
        x={1440}
        y={700}
        accent="#16a34a"
        startSec={12.5}
        endSec={22}
      />
    </AbsoluteFill>
  );
};

export const RuteAdminScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const sec = frame / fps;
  const showAdmin = sec >= 22.5;

  const adminPanelSpring = spring({
    frame: Math.max(0, frame - Math.round(22.5 * fps)),
    fps,
    config: { damping: 14, stiffness: 120 },
  });

  return (
    <AbsoluteFill>
      {!showAdmin ? (
        <>
          <BrowserZoomStage
            videoSrc="recordings/rec_05_rute.mp4"
            playbackRate={0.78}
            zoomKeyframes={[
              { sec: 0, scale: 1.0, originX: 50, originY: 30 },
              { sec: 5, scale: 1.12, originX: 40, originY: 35 },
              { sec: 12, scale: 1.08, originX: 50, originY: 60 },
              { sec: 20, scale: 1.0, originX: 50, originY: 50 },
            ]}
          />
          <MotionCallout
            badge="FITUR 7 • PANDUAN RUTE WISATA"
            title="3 Jalur Seru Google Maps + Bantuan 24 Jam"
            desc="Ada peta rute Parapat–Tomok–Tuktuk, Pangururan–Holbung–Tele, dan Balige–Bulbul + tombol WhatsApp Admin & Darurat 24 Jam."
            x={1440}
            y={86}
            startSec={1.5}
            endSec={21.5}
          />
        </>
      ) : (
        <>
          <BrowserZoomStage
            videoSrc="recordings/rec_06_admin.mp4"
            playbackRate={0.75}
            zoomKeyframes={[
              { sec: 0, scale: 1.0, originX: 50, originY: 45 },
              { sec: 6, scale: 1.1, originX: 50, originY: 48 },
              { sec: 13, scale: 1.0, originX: 50, originY: 50 },
            ]}
          />
          <div
            style={{
              position: "absolute",
              right: 36,
              top: 88,
              width: 530,
              borderRadius: 24,
              background: "rgba(15, 23, 42, 0.92)",
              border: "2px solid #007aff",
              boxShadow: "0 20px 50px rgba(15, 23, 42, 0.4)",
              padding: "24px 26px",
              color: "#ffffff",
              fontFamily: FONT,
              opacity: adminPanelSpring,
              scale: String(interpolate(adminPanelSpring, [0, 1], [0.92, 1])),
            }}
          >
            <div style={{ fontSize: 15, fontWeight: 800, color: "#38bdf8" }}>
              HALAMAN KHUSUS STAF & PEMILIK
            </div>
            <div style={{ fontSize: 28, fontWeight: 900, margin: "4px 0 14px" }}>
              Semua Teratur & Aman
            </div>
            <div style={{ display: "grid", gap: 10, fontSize: 18 }}>
              {[
                "Masuk akun staf dengan kode keamanan tambahan",
                "Cek foto KTP & SIM penyewa sebelum serah terima",
                "Catat kondisi 7 bagian kendaraan saat ambil & kembali",
                "Hitung keterlambatan atau kerusakan secara jelas",
                "Laporan pembagian hasil pemilik kendaraan otomatis",
              ].map((line) => (
                <div
                  key={line}
                  style={{
                    padding: "10px 14px",
                    borderRadius: 12,
                    background: "rgba(255,255,255,0.12)",
                    fontWeight: 700,
                  }}
                >
                  {line}
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </AbsoluteFill>
  );
};

export const OutroScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enter = spring({ frame, fps, config: { damping: 14, stiffness: 110 } });
  const ctaPulse = 1 + 0.03 * Math.sin(frame * 0.16);

  const features = [
    { no: "01", title: "Pilih Kendaraan Sesuai Selera", desc: "Motor matic Rp100rb/hari & mobil MPV Rp400rb/hari" },
    { no: "02", title: "Cek Jadwal & 6 Titik Ketemuan", desc: "Tahu tanggal kosong & bebas pilih lokasi antar-jemput" },
    { no: "03", title: "KTP & SIM Asli Tidak Ditahan", desc: "Kirim foto lewat HP, kartu asli tetap di dompetmu" },
    { no: "04", title: "Bayar QRIS & Jaminan Balik 100%", desc: "Bisa bayar lunas atau DP setengahnya dulu" },
    { no: "05", title: "Tiket QR & Pantau Pesanan", desc: "Ambil kunci cepat pakai QR & cek status sewa kapan aja" },
    { no: "06", title: "Panduan Rute & Bantuan 24 Jam", desc: "3 jalur wisata Google Maps + kontak darurat siap bantu" },
  ];

  return (
    <AbsoluteFill>
      <TobaBackdrop variant="vivid" />
      <AbsoluteFill
        style={{
          background: "rgba(255,255,255,0.85)",
          padding: "82px 72px 98px",
          fontFamily: FONT,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          alignItems: "center",
          opacity: enter,
        }}
      >
        <div style={{ textAlign: "center" }}>
          <Img
            src={staticFile("images/logo.jpeg")}
            style={{ width: 92, height: 92, borderRadius: 999, margin: "0 auto" }}
          />
          <h2 style={{ fontSize: 56, fontWeight: 900, color: "#0f172a", margin: "10px 0 4px" }}>
            Semua Lengkap di Tao Toba Mobility!
          </h2>
          <div style={{ fontSize: 25, fontWeight: 700, color: "#007aff" }}>
            Horas! Jelajah Danau Toba Makin Mudah, Aman & Bebas Ribet
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
            gap: 20,
            width: "100%",
          }}
        >
          {features.map((f, idx) => {
            const sp = spring({
              frame: Math.max(0, frame - idx * 9),
              fps,
              config: { damping: 14, stiffness: 130 },
            });
            return (
              <div
                key={f.no}
                style={{
                  padding: "20px 22px",
                  borderRadius: 22,
                  background: "rgba(241,245,249,0.95)",
                  border: "1.5px solid rgba(0,122,255,0.2)",
                  opacity: sp,
                  scale: String(interpolate(sp, [0, 1], [0.9, 1])),
                }}
              >
                <div style={{ fontSize: 16, fontWeight: 900, color: "#007aff" }}>FITUR {f.no}</div>
                <div style={{ fontSize: 23, fontWeight: 800, color: "#0f172a", marginTop: 4 }}>
                  {f.title}
                </div>
                <div style={{ fontSize: 17, color: "#475569", marginTop: 6, lineHeight: 1.38 }}>
                  {f.desc}
                </div>
              </div>
            );
          })}
        </div>

        <div
          style={{
            padding: "18px 48px",
            borderRadius: 999,
            background: "linear-gradient(90deg, #007aff 0%, #0ea5e9 100%)",
            color: "#ffffff",
            fontSize: 30,
            fontWeight: 900,
            boxShadow: "0 16px 36px rgba(0,122,255,0.34)",
            scale: String(ctaPulse),
          }}
        >
          Pesan Sekarang: https://tao-toba-mobility.vercel.app
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
