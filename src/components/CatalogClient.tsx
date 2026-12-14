"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BookingWizard, type CatalogVehicle } from "./BookingWizard";
import { VehicleDetailBubble } from "./VehicleDetailBubble";
import { MAX_RENTAL_DAYS, computeExtraDaysBreakdown } from "@/domain/pricing";
import { addDaysYmd } from "@/domain/maintenance-buffer";

function idr(n: number): string {
  return `Rp${Math.trunc(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

const PICKUP_HOURS_24 = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`);

function defaultDates() {
  const now = Date.now() + 7 * 3_600_000;
  const today = new Date(now).toISOString().slice(0, 10);
  const s = new Date(now + 86_400_000).toISOString().slice(0, 10);
  const e = new Date(now + 2 * 86_400_000).toISOString().slice(0, 10);
  return { today, s, e };
}

const WHY_CHOOSE_ITEMS = [
  {
    badge: "01",
    title: "Harga Transparan & Bebas Calo",
    desc: "Tarif sewa harian resmi (mulai 1 hari s.d. 5 hari) dihitung otomatis di awal tanpa biaya tersembunyi dan tanpa tawar-menawar di lokasi wisata.",
  },
  {
    badge: "02",
    title: "KTP & SIM Asli Tidak Ditahan",
    desc: "Verifikasi identitas cukup dengan mengunggah foto KTP/SIM terenkripsi di website. Dokumen fisik asli tetap Anda pegang selama berlibur.",
  },
  {
    badge: "03",
    title: "Deposit Jaminan 100% Refundable",
    desc: "Uang deposit jaminan dikembalikan 100% utuh ke rekening Anda setelah masa sewa selesai dan kendaraan dikembalikan dalam kondisi baik.",
  },
  {
    badge: "04",
    title: "Armada Mitra Lokal Siap Tanjakan",
    desc: "Setiap motor matic dan MPV melewati pemeriksaan 7 komponen fisik (mesin, rem, ban, lampu, STNK, perlengkapan, kebersihan) serta perawatan berkala.",
  },
  {
    badge: "05",
    title: "QRIS Nasional Otomatis (Lunas / DP 50%)",
    desc: "Pembayaran praktis menggunakan QRIS Standar Pembayaran Nasional (GPN) dengan nominal otomatis—mendukung opsi Bayar Lunas maupun DP 50% Sewa.",
  },
  {
    badge: "06",
    title: "Serah Terima di 6 Titik Strategis Toba",
    desc: "Unit diantar dan dijemput di Pelabuhan Ajibata, Tigaraja (Parapat), Dermaga Tomok, Tuktuk Siadong, Pangururan (Samosir), hingga Balige.",
  },
] as const;

const FAQ_ITEMS = [
  {
    q: "Berapa minimal dan maksimal durasi sewa kendaraan di Tao Toba Mobility?",
    a: "Minimal sewa adalah 1 hari (siklus 24 jam) dan maksimal 5 hari per pemesanan. Anda bebas memilih durasi 1, 2, 3, 4, atau 5 hari baik melalui tombol durasi di halaman katalog maupun saat berada di formulir pemesanan.",
  },
  {
    q: "Apakah KTP atau SIM asli saya akan ditahan saat serah terima kendaraan?",
    a: "Tidak. Kami tidak menahan KTP atau SIM fisik asli Anda. Proses verifikasi dilakukan secara digital melalui foto KTP & SIM yang diunggah terenkripsi saat pemesanan. Petugas lapangan hanya mencocokkan E-Voucher QR dengan kartu identitas Anda saat penyerahan kunci.",
  },
  {
    q: "Bagaimana aturan jam ambil, jam pengembalian, dan toleransi keterlambatan?",
    a: "Jam pengembalian sama dengan jam ambil yang Anda pilih (siklus 24 jam per hari sewa). Kami memberikan toleransi keterlambatan selama 60 menit tanpa denda. Apabila melewati batas toleransi 60 menit, berlaku denda keterlambatan sebesar 10% dari tarif sewa harian per jam.",
  },
  {
    q: "Apakah pembayaran harus langsung lunas atau bisa bayar DP (Uang Muka) dulu?",
    a: "Anda dapat memilih salah satu: (1) Bayar Lunas + Deposit sekaligus via QRIS, atau (2) Bayar DP 50% Biaya Sewa terlebih dahulu via QRIS untuk mengunci jadwal kendaraan, kemudian melunasi sisa 50% sewa beserta deposit saat serah terima unit.",
  },
  {
    q: "Kapan uang deposit jaminan (Refundable) dikembalikan kepada penyewa?",
    a: "Deposit jaminan (Rp300.000 untuk Motor Matic dan Rp1.000.000 untuk Mobil MPV) dikembalikan 100% penuh setelah kendaraan dikembalikan tepat waktu dan lolos pemeriksaan kondisi akhir tanpa kerusakan baru.",
  },
  {
    q: "Apa saja fasilitas yang sudah termasuk dalam paket sewa motor dan mobil?",
    a: "Untuk Motor Matic sudah termasuk 2 Helm SNI, Jas Hujan, Kunci Ganda, dan STNK aktif. Untuk Mobil MPV sudah termasuk AC Double Blower, Audio/USB Charger, Kotak P3K, serta pilihan skema Lepas Kunci maupun Dengan Sopir lokal berpengalaman.",
  },
  {
    q: "Bagaimana cara memesan kendaraan yang sedang berstatus 'Tidak Tersedia'?",
    a: "Klik tombol 'Cek Tanggal Kosong' pada kartu kendaraan tersebut. Sistem akan menampilkan jadwal selesai pemakaian beserta masa perawatan rutin (1–2 hari), dan Anda dapat langsung menekan tombol Booking untuk tanggal tepat setelah perawatan selesai.",
  },
] as const;

export function CatalogClient(props: { initialVehicles: CatalogVehicle[]; dbReady: boolean }) {
  const defaults = useMemo(defaultDates, []);
  const [vehicles, setVehicles] = useState<CatalogVehicle[]>(props.initialVehicles);
  const [category, setCategory] = useState<"ALL" | "MOTOR" | "MPV">("ALL");
  const [search, setSearch] = useState("");
  const [suggestOpen, setSuggestOpen] = useState(false);
  const searchWrapRef = useRef<HTMLDivElement | null>(null);

  const [startDate, setStartDate] = useState(defaults.s);
  const [endDate, setEndDate] = useState(defaults.e);
  const [pickupTime, setPickupTime] = useState("09:00");
  const [scheme, setScheme] = useState<"LEPAS_KUNCI" | "DENGAN_SOPIR">("LEPAS_KUNCI");
  const [selectedId, setSelectedId] = useState<string | null>(props.initialVehicles[0]?.id ?? null);
  const [loading, setLoading] = useState(false);
  const [fetchErr, setFetchErr] = useState<string | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [detailVehicle, setDetailVehicle] = useState<CatalogVehicle | null>(null);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  // Close autosuggest dropdown when clicking outside
  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setSuggestOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  // Clean up legacy 2-day localStorage key and restore v2 filter (1-5 days)
  useEffect(() => {
    try {
      localStorage.removeItem("ttm_filter");
      const saved = localStorage.getItem("ttm_filter_v2");
      if (!saved) return;
      const parsed = JSON.parse(saved) as { startDate?: string; endDate?: string; pickupTime?: string };
      const s = parsed.startDate && parsed.startDate >= defaults.today ? parsed.startDate : defaults.s;
      setStartDate(s);
      if (parsed.endDate && parsed.endDate > s) {
        const diff = Math.round((Date.parse(`${parsed.endDate}T00:00:00Z`) - Date.parse(`${s}T00:00:00Z`)) / 86_400_000);
        if (diff >= 1 && diff <= MAX_RENTAL_DAYS) {
          setEndDate(parsed.endDate);
        } else {
          setEndDate(addDaysYmd(s, 1));
        }
      }
      if (parsed.pickupTime) setPickupTime(parsed.pickupTime);
    } catch {
      // ignore invalid localStorage
    }
  }, [defaults.s, defaults.today]);

  useEffect(() => {
    try {
      localStorage.setItem("ttm_filter_v2", JSON.stringify({ startDate, endDate, pickupTime }));
    } catch {
      // ignore quota errors
    }
  }, [startDate, endDate, pickupTime]);

  const rentalDays = useMemo(() => {
    const d = Math.round((Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86_400_000);
    return Number.isFinite(d) ? d : 0;
  }, [startDate, endDate]);

  const dateTooLong = rentalDays > MAX_RENTAL_DAYS;
  const dateInvalid = rentalDays < 1 || dateTooLong;
  const minEndDate = useMemo(() => addDaysYmd(startDate, 1), [startDate]);
  const maxEndDate = useMemo(() => addDaysYmd(startDate, MAX_RENTAL_DAYS), [startDate]);

  function handleStartDateChange(nextStart: string) {
    setStartDate(nextStart);
    if (!nextStart) return;
    const currentSpan = rentalDays >= 1 && rentalDays <= MAX_RENTAL_DAYS ? rentalDays : 1;
    setEndDate(addDaysYmd(nextStart, currentSpan));
  }

  function handlePickDuration(days: number) {
    const clamped = Math.max(1, Math.min(MAX_RENTAL_DAYS, days));
    setEndDate(addDaysYmd(startDate, clamped));
  }

  async function refreshAvailability(overrideStart?: string, overrideEnd?: string) {
    const s = overrideStart ?? startDate;
    const e = overrideEnd ?? endDate;
    const diff = Math.round((Date.parse(`${e}T00:00:00Z`) - Date.parse(`${s}T00:00:00Z`)) / 86_400_000);
    if (!Number.isFinite(diff) || diff < 1 || diff > MAX_RENTAL_DAYS) return;

    setLoading(true);
    setFetchErr(null);
    const delays = [1000, 2000, 4000];
    for (let attempt = 0; attempt <= 3; attempt++) {
      try {
        const qs = new URLSearchParams({ start_date: s, end_date: e });
        const res = await fetch(`/api/v1/vehicles?${qs.toString()}`);
        const json = await res.json();
        if (!res.ok) {
          setFetchErr(json.error?.message ?? "Gagal memuat ketersediaan.");
          setLoading(false);
          return;
        }
        setVehicles(json.data);
        setLoading(false);
        return;
      } catch {
        if (attempt < 3) {
          await new Promise((r) => setTimeout(r, delays[attempt]));
        } else {
          setFetchErr("Koneksi terputus. Coba lagi");
          setLoading(false);
        }
      }
    }
  }

  // Automatically re-check availability whenever startDate or endDate changes
  useEffect(() => {
    if (!dateInvalid) {
      void refreshAvailability(startDate, endDate);
    }
  }, [startDate, endDate, dateInvalid]);

  const suggestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vehicles.filter((v) => {
      if (category !== "ALL" && v.type !== category) return false;
      if (!q) return true;
      return v.name.toLowerCase().includes(q) || v.partner_name.toLowerCase().includes(q);
    });
  }, [vehicles, category, search]);

  const filtered = suggestions;

  const selectedVehicle = useMemo(
    () => filtered.find((v) => v.id === selectedId) ?? filtered.find((v) => v.available) ?? null,
    [filtered, selectedId]
  );

  // Driver scheme only allowed for MPV (PRD F1)
  useEffect(() => {
    if (selectedVehicle && selectedVehicle.type === "MOTOR" && scheme === "DENGAN_SOPIR") {
      setScheme("LEPAS_KUNCI");
    }
  }, [selectedVehicle, scheme]);

  const effectiveTotal = useMemo(() => {
    if (!selectedVehicle || dateInvalid) return 0;
    const perDay =
      selectedVehicle.daily_rate_idr +
      (scheme === "DENGAN_SOPIR" && selectedVehicle.type === "MPV" ? selectedVehicle.driver_daily_idr : 0);
    return perDay * rentalDays;
  }, [selectedVehicle, scheme, rentalDays, dateInvalid]);

  return (
    <div className="container">
      <section className="hero-header">
        <h1 className="hero-headline">Sewa motor &amp; mobil di Danau Toba tanpa tawar-menawar</h1>
        <p className="hero-lead">
          Bebas pilih durasi 1 s.d. 5 hari, unggah KTP/SIM sebelum pembayaran QRIS, deposit 100% refundable.
        </p>

        {!props.dbReady && (
          <div className="error-box" style={{ marginTop: "14px" }}>
            Database PostgreSQL 18 belum tersambung atau belum dimigrasi. Isi password di <code>.env</code>, lalu jalankan{" "}
            <code>npm run db:migrate</code> dan <code>npm run db:seed</code>.
          </div>
        )}

        <div className="glass-panel filter-bar" role="search">
          {/* Autosuggest / Dropdown Vehicle Search */}
          <div className="field-group" ref={searchWrapRef} style={{ position: "relative" }}>
            <label htmlFor="f-search" className="field-label">Cari / Pilih Armada</label>
            <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
              <input
                id="f-search"
                className="glass-input"
                placeholder="Pilih Vario, BeAT, Avanza, Zenix..."
                value={search}
                autoComplete="off"
                onFocus={() => setSuggestOpen(true)}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setSuggestOpen(true);
                }}
                style={{ paddingRight: search ? "34px" : "12px" }}
              />
              {search && (
                <button
                  type="button"
                  aria-label="Hapus pencarian"
                  className="search-clear-btn"
                  onClick={() => {
                    setSearch("");
                    setSuggestOpen(false);
                  }}
                >
                  ✕
                </button>
              )}
            </div>

            {suggestOpen && (
              <div className="autosuggest-menu" role="listbox" aria-label="Saran armada tersedia">
                <button
                  type="button"
                  className="autosuggest-item"
                  onClick={() => {
                    setSearch("");
                    setSuggestOpen(false);
                  }}
                >
                  <span><strong>Tampilkan Semua Armada ({vehicles.length} Unit)</strong></span>
                  <span className="autosuggest-tag">Semua</span>
                </button>
                {suggestions.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className="autosuggest-item"
                    onClick={() => {
                      setSearch(v.name);
                      if (v.available) setSelectedId(v.id);
                      setSuggestOpen(false);
                    }}
                  >
                    <div style={{ textAlign: "left" }}>
                      <div style={{ fontWeight: 700, fontSize: "0.84rem", color: "#0f172a" }}>{v.name}</div>
                      <div style={{ fontSize: "0.72rem", color: "#475569" }}>
                        {v.type === "MOTOR" ? "Motor Matic" : `${v.seats} Kursi MPV`} &middot; {idr(v.daily_rate_idr)}/hari
                      </div>
                    </div>
                    <span className={`autosuggest-tag ${v.available ? "ok" : "busy"}`}>
                      {v.available ? "Tersedia" : "Penuh"}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="field-group">
            <label htmlFor="f-start" className="field-label">Tanggal Pinjam</label>
            <input
              id="f-start"
              type="date"
              min={defaults.today}
              className="glass-input"
              value={startDate}
              onChange={(e) => handleStartDateChange(e.target.value)}
            />
          </div>
          <div className="field-group">
            <label htmlFor="f-end" className="field-label">Tanggal Kembali (1–{MAX_RENTAL_DAYS} Hari)</label>
            <input
              id="f-end"
              type="date"
              min={minEndDate}
              max={maxEndDate}
              className="glass-input"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              aria-describedby={dateInvalid ? "date-err" : undefined}
            />
          </div>
          <div className="field-group">
            <label htmlFor="f-time" className="field-label">Jam Ambil (24 Jam)</label>
            <select
              id="f-time"
              className="glass-input"
              value={pickupTime}
              onChange={(e) => setPickupTime(e.target.value)}
            >
              {PICKUP_HOURS_24.map((t) => (
                <option key={t} value={t}>{t} WIB</option>
              ))}
            </select>
          </div>
          <div className="field-group" style={{ justifyContent: "flex-end" }}>
            <button
              type="button"
              className="cta-btn"
              disabled={loading || dateInvalid}
              onClick={() => void refreshAvailability()}
            >
              {loading ? "Memeriksa..." : "Cek Ketersediaan"}
            </button>
          </div>

          {/* Direct 1-to-5 Day Quick Duration Buttons & Return Time Info */}
          <div className="filter-rule-hint">
            <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
              <span style={{ fontWeight: 700 }}>Pilih Durasi Sewa:</span>
              {[1, 2, 3, 4, 5].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => handlePickDuration(d)}
                  className={`duration-pill ${rentalDays === d ? "active" : ""}`}
                >
                  {d} Hari
                </button>
              ))}
            </div>
            {!dateInvalid && (
              <span>
                Kembali: <strong>{endDate} pukul {pickupTime} WIB</strong> (Toleransi 60 menit)
              </span>
            )}
          </div>
        </div>

        {dateInvalid && (
          <div id="date-err" className="error-box" style={{ marginTop: "10px" }}>
            {dateTooLong
              ? `Peminjaman maksimal ${MAX_RENTAL_DAYS} hari. Pilih durasi antara 1 s.d. ${MAX_RENTAL_DAYS} hari.`
              : "Durasi peminjaman mulai dari 1 hari s.d. 5 hari. Tanggal kembali harus setelah tanggal pinjam."}
          </div>
        )}

        {fetchErr && (
          <div className="error-box" style={{ marginTop: "10px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>{fetchErr}</span>
            <button type="button" className="secondary-btn" onClick={() => void refreshAvailability()}>
              Muat ulang
            </button>
          </div>
        )}

        <div className="pill-row" role="tablist" aria-label="Kategori kendaraan">
          {(
            [
              { id: "ALL", label: `Semua Armada (${vehicles.length})` },
              { id: "MOTOR", label: "Motor Matic (2 Helm SNI)" },
              { id: "MPV", label: "Mobil MPV (7 Kursi)" },
            ] as const
          ).map((c) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={category === c.id}
              className={`cat-pill ${category === c.id ? "active" : ""}`}
              onClick={() => setCategory(c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>
      </section>

      <section className="fleet-grid" aria-label="Daftar armada" style={{ marginBottom: "36px" }}>
        {filtered.map((v) => {
          const isSelected = selectedVehicle?.id === v.id;
          const unitPerDay =
            v.daily_rate_idr + (scheme === "DENGAN_SOPIR" && v.type === "MPV" ? v.driver_daily_idr : 0);
          const facilitySummary =
            v.type === "MOTOR" ? "2 Helm SNI & Jas Hujan" : "AC Double Blower & P3K";

          return (
            <article
              key={v.id}
              className={`glass-panel vehicle-card ${isSelected ? "selected" : ""} ${!v.available ? "unavailable-card" : ""}`}
              onClick={() => {
                if (v.available) {
                  setSelectedId(v.id);
                } else {
                  setDetailVehicle(v);
                }
              }}
            >
              <div
                className="vehicle-photo-wrap"
                onClick={(e) => {
                  e.stopPropagation();
                  setDetailVehicle(v);
                }}
                title="Klik untuk melihat detail & spesifikasi kendaraan"
              >
                <img
                  src={v.photos[0] ?? "/images/motor-vario-cbs.webp"}
                  alt={v.name}
                  className="vehicle-photo"
                  loading="lazy"
                />
                <span className={`status-badge ${v.available ? "ok" : "busy"}`}>
                  {v.available ? "Tersedia" : "Tidak Tersedia"}
                </span>
                <button
                  type="button"
                  className="dblclick-hint"
                  onClick={(e) => {
                    e.stopPropagation();
                    setDetailVehicle(v);
                  }}
                >
                  Lihat Detail
                </button>
              </div>
              <div className="vehicle-body">
                <div className="vehicle-title-row">
                  <div>
                    <h2 className="vehicle-name">{v.name}</h2>
                    <div className="vehicle-meta">
                      {v.type === "MOTOR" ? `${v.engine_cc ?? 125}cc Matic` : `${v.seats} Penumpang`} &middot; Mitra {v.partner_name}
                    </div>
                  </div>
                </div>
                <div className="vehicle-meta vehicle-deposit-sub">
                  Deposit refundable {idr(v.deposit_idr)} &middot; {facilitySummary}
                </div>
                <div className="vehicle-price-row">
                  <div>
                    <span className="price-main">{idr(v.daily_rate_idr)}</span>
                    <span className="price-unit"> / hari</span>
                  </div>
                  {!dateInvalid && (
                    <div className="price-total">
                      Total ({rentalDays} hari):
                      <br />
                      {idr(unitPerDay * rentalDays)}
                      {rentalDays > 2 && (
                        <div className="price-extra-day">
                          +{rentalDays - 2} hari (&gt;2 hr): +{idr(unitPerDay * (rentalDays - 2))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Explicit 1-Click Action Buttons */}
                <div className="vehicle-card-actions">
                  {v.available ? (
                    <>
                      <button
                        type="button"
                        className="card-action-btn secondary"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDetailVehicle(v);
                        }}
                      >
                        Detail
                      </button>
                      <button
                        type="button"
                        className={`card-action-btn ${isSelected ? "active" : "primary"}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedId(v.id);
                          setWizardOpen(true);
                        }}
                      >
                        {isSelected ? "Sewa Unit →" : "Pilih & Sewa"}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="card-action-btn unavailable"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDetailVehicle(v);
                      }}
                    >
                      Cek Tanggal Kosong →
                    </button>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </section>

      {/* SECTION: Mengapa Memilih Tao Toba Mobility */}
      <section className="why-toba-section" aria-labelledby="why-toba-heading">
        <div className="section-head-center">
          <span className="section-eyebrow">KEUNGGULAN LAYANAN RESMI</span>
          <h2 id="why-toba-heading" className="section-title-main">
            Mengapa Memilih Tao Toba Mobility?
          </h2>
          <p className="section-sub-main">
            Platform penyewaan motor matic dan mobil MPV mitra lokal Danau Toba dengan kepastian unit, keamanan data pribadi, dan transparansi harga penuh.
          </p>
        </div>

        <div className="why-toba-grid">
          {WHY_CHOOSE_ITEMS.map((item) => (
            <article key={item.badge} className="glass-panel why-toba-card">
              <div className="why-toba-num">{item.badge}</div>
              <h3 className="why-toba-title">{item.title}</h3>
              <p className="why-toba-desc">{item.desc}</p>
            </article>
          ))}
        </div>
      </section>

      {/* SECTION: Pertanyaan yang Sering Diajukan (FAQ) */}
      <section className="faq-toba-section" aria-labelledby="faq-toba-heading">
        <div className="section-head-center">
          <span className="section-eyebrow">PUSAT BANTUAN &amp; INFORMASI</span>
          <h2 id="faq-toba-heading" className="section-title-main">
            Pertanyaan yang Sering Diajukan (FAQ)
          </h2>
          <p className="section-sub-main">
            Jawaban lengkap seputar durasi sewa 1–5 hari, verifikasi tanpa tahan KTP asli, pembayaran QRIS, hingga pengembalian deposit.
          </p>
        </div>

        <div className="faq-list">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaqIdx === idx;
            return (
              <div key={item.q} className={`glass-panel faq-item ${isOpen ? "open" : ""}`}>
                <button
                  type="button"
                  className="faq-question-btn"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                >
                  <span>{item.q}</span>
                  <span className="faq-toggle-icon">{isOpen ? "−" : "+"}</span>
                </button>
                {isOpen && <div className="faq-answer">{item.a}</div>}
              </div>
            );
          })}
        </div>
      </section>

      {/* Floating bottom dock */}
      <div className="floating-bar" role="region" aria-label="Ringkasan sewa">
        <div className="scheme-toggle" role="group" aria-label="Skema sewa">
          <button
            type="button"
            className={`scheme-btn ${scheme === "LEPAS_KUNCI" ? "active" : ""}`}
            onClick={() => setScheme("LEPAS_KUNCI")}
          >
            Lepas Kunci
          </button>
          <button
            type="button"
            className={`scheme-btn ${scheme === "DENGAN_SOPIR" ? "active" : ""}`}
            disabled={selectedVehicle?.type === "MOTOR"}
            title={selectedVehicle?.type === "MOTOR" ? "Dengan sopir hanya untuk MPV" : undefined}
            onClick={() => setScheme("DENGAN_SOPIR")}
          >
            Dengan Sopir
          </button>
        </div>

        <div className="floating-summary">
          {selectedVehicle && !dateInvalid && (() => {
            const br = computeExtraDaysBreakdown({
              rentalDays,
              vehicleDailyIdr: selectedVehicle.daily_rate_idr,
              driverDailyIdr: selectedVehicle.driver_daily_idr,
              scheme: selectedVehicle.type === "MPV" ? scheme : "LEPAS_KUNCI",
            });
            return (
              <div className="floating-meta">
                <div className="floating-vehicle-name">
                  {selectedVehicle.name} ({rentalDays} hari{br.extraDaysOver2 > 0 ? ` · +${br.extraDaysOver2} hr: +${idr(br.extraAmountOver2Idr)}` : ""})
                </div>
                <div className="floating-vehicle-price">
                  {idr(effectiveTotal)}{" "}
                  <span style={{ fontSize: "0.72rem", fontWeight: 600, color: "var(--ink-muted)" }}>
                    (+Dep {idr(selectedVehicle.deposit_idr)})
                  </span>
                </div>
              </div>
            );
          })()}
          <button
            type="button"
            className="cta-btn"
            disabled={!selectedVehicle || !selectedVehicle.available || dateInvalid}
            onClick={() => setWizardOpen(true)}
          >
            Sewa Sekarang
          </button>
        </div>
      </div>

      {detailVehicle && (
        <VehicleDetailBubble
          vehicle={detailVehicle}
          startDate={startDate}
          rentalDays={rentalDays}
          scheme={scheme}
          onClose={() => setDetailVehicle(null)}
          onRentNow={(v) => {
            setVehicles((prev) =>
              prev.map((item) => (item.id === v.id ? { ...item, available: true } : item))
            );
            setSelectedId(v.id);
            setDetailVehicle(null);
            setWizardOpen(true);
          }}
          onBookNextSlot={(v, nextStart, nextEnd) => {
            setStartDate(nextStart);
            setEndDate(nextEnd);
            setVehicles((prev) =>
              prev.map((item) => (item.id === v.id ? { ...item, available: true } : item))
            );
            setSelectedId(v.id);
            setDetailVehicle(null);
            setWizardOpen(true);
            void refreshAvailability(nextStart, nextEnd);
          }}
        />
      )}

      {wizardOpen && selectedVehicle && !dateInvalid && (
        <BookingWizard
          vehicle={selectedVehicle}
          startDate={startDate}
          endDate={endDate}
          pickupTime={pickupTime}
          scheme={selectedVehicle.type === "MOTOR" ? "LEPAS_KUNCI" : scheme}
          onDateChange={(nextStart, nextEnd, nextTime) => {
            setStartDate(nextStart);
            setEndDate(nextEnd);
            setPickupTime(nextTime);
          }}
          onClose={() => setWizardOpen(false)}
        />
      )}
    </div>
  );
}
