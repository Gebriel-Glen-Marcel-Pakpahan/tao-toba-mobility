"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  diffDaysYmd,
  formatMonthLabelId,
  formatShortDateId,
  shiftMonth,
} from "@/lib/schedule-utils";

interface ScheduleBlock {
  id: string;
  kind: "HOLD" | "CONFIRMED" | "MAINTENANCE";
  start_date: string;
  end_date: string;
  booking_code?: string | null;
  customer_name?: string | null;
}

interface ScheduleVehicle {
  id: string;
  type: "MOTOR" | "MPV";
  name: string;
  plate_no?: string;
  seats: number;
  engine_cc: number | null;
  partner_name: string;
  daily_rate_idr: number;
  blocks: ScheduleBlock[];
}

interface SchedulePayload {
  month: string;
  month_start: string;
  month_end_exclusive: string;
  days_in_month: number;
  vehicles: ScheduleVehicle[];
}

function idr(n: number): string {
  return `Rp${Math.trunc(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

function blockStyle(kind: ScheduleBlock["kind"]): {
  label: string;
  cellBg: string;
  cellColor: string;
  cellBorder: string;
  chipBg: string;
  chipColor: string;
  chipBorder: string;
} {
  if (kind === "CONFIRMED") {
    return {
      label: "Dipesan (ACC)",
      cellBg: "#0284c7",
      cellColor: "#ffffff",
      cellBorder: "#0369a1",
      chipBg: "rgba(14, 165, 233, 0.14)",
      chipColor: "#0c4a6e",
      chipBorder: "rgba(14, 165, 233, 0.45)",
    };
  }
  if (kind === "HOLD") {
    return {
      label: "Menunggu Verifikasi (Hold)",
      cellBg: "#f59e0b",
      cellColor: "#451a03",
      cellBorder: "#d97706",
      chipBg: "rgba(245, 158, 11, 0.16)",
      chipColor: "#92400e",
      chipBorder: "rgba(245, 158, 11, 0.48)",
    };
  }
  return {
    label: "Perawatan (Maintenance)",
    cellBg: "#e11d48",
    cellColor: "#ffffff",
    cellBorder: "#be123c",
    chipBg: "rgba(225, 29, 72, 0.14)",
    chipColor: "#9f1239",
    chipBorder: "rgba(225, 29, 72, 0.42)",
  };
}

function findBlockForDay(blocks: ScheduleBlock[], ymd: string): ScheduleBlock | null {
  for (const b of blocks) {
    if (b.start_date <= ymd && ymd < b.end_date) {
      return b;
    }
  }
  return null;
}

export function ScheduleClient(props: { initialMonth: string }) {
  const [month, setMonth] = useState(props.initialMonth);
  const [typeFilter, setTypeFilter] = useState<"ALL" | "MOTOR" | "MPV">("ALL");
  const [data, setData] = useState<SchedulePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadSchedule(targetMonth: string, targetType: "ALL" | "MOTOR" | "MPV") {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ month: targetMonth });
      if (targetType !== "ALL") qs.set("type", targetType);
      const res = await fetch(`/api/v1/schedule?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error?.message ?? "Gagal memuat jadwal armada.");
        return;
      }
      setData(json.data);
    } catch {
      setError("Koneksi terputus saat memuat jadwal.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadSchedule(month, typeFilter);
  }, [month, typeFilter]);

  return (
    <div className="container" style={{ padding: "24px 16px 64px" }}>
      <section className="glass-panel" style={{ padding: "20px", marginBottom: "18px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
          <div>
            <h1 style={{ fontSize: "1.45rem", fontWeight: 800 }}>Kalender Ketersediaan Armada Danau Toba</h1>
            <p style={{ fontSize: "0.88rem", color: "var(--ink-secondary)", marginTop: "4px" }}>
              Cek kotak tanggal per hari (1 s.d. {data?.days_in_month ?? 30}): kotak hijau berarti kendaraan kosong dan siap dipesan.
            </p>
          </div>
          <div className="schedule-month-nav">
            <button
              type="button"
              className="nav-pill"
              onClick={() => setMonth((m) => shiftMonth(m, -1))}
            >
              ← Bulan Sebelumnya
            </button>
            <span
              className="nav-user-badge schedule-month-label"
              style={{ minWidth: "155px", justifyContent: "center", fontSize: "0.9rem" }}
            >
              {formatMonthLabelId(month)}
            </span>
            <button
              type="button"
              className="nav-pill"
              onClick={() => setMonth((m) => shiftMonth(m, 1))}
            >
              Bulan Berikutnya →
            </button>
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginTop: "14px" }}>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            {(
              [
                ["ALL", "Semua Armada"],
                ["MOTOR", "Motor Matic"],
                ["MPV", "Mobil MPV"],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={`cat-pill ${typeFilter === val ? "active" : ""}`}
                onClick={() => setTypeFilter(val)}
              >
                {label}
              </button>
            ))}
          </div>

          <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", fontSize: "0.78rem", fontWeight: 700 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
              <span style={{ width: 14, height: 14, borderRadius: 4, background: "#d1fae5", border: "1.5px solid #10b981" }} /> Kosong (Tersedia)
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
              <span style={{ width: 14, height: 14, borderRadius: 4, background: "#0284c7" }} /> Dipesan (ACC)
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
              <span style={{ width: 14, height: 14, borderRadius: 4, background: "#f59e0b" }} /> Menunggu Verifikasi
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
              <span style={{ width: 14, height: 14, borderRadius: 4, background: "#e11d48" }} /> Perawatan
            </span>
          </div>
        </div>
      </section>

      {error && (
        <div className="error-box" style={{ marginBottom: "14px" }}>
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="glass-panel-light" style={{ padding: "24px", textAlign: "center", fontWeight: 700 }}>
          Memuat kalender armada...
        </div>
      ) : (
        <div style={{ display: "grid", gap: "14px" }}>
          {data?.vehicles.map((v) => {
            const daysArray = Array.from({ length: data.days_in_month }, (_, idx) => idx + 1);
            let availableDaysCount = 0;
            const dayCells = daysArray.map((dayNum) => {
              const ymd = `${data.month}-${String(dayNum).padStart(2, "0")}`;
              const matched = findBlockForDay(v.blocks, ymd);
              if (!matched) availableDaysCount++;
              return { dayNum, ymd, matched };
            });

            return (
              <article key={v.id} className="glass-panel-light" style={{ padding: "18px", display: "grid", gap: "12px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <h2 style={{ fontSize: "1.06rem", fontWeight: 800, color: "#0f172a" }}>{v.name}</h2>
                      <span
                        style={{
                          padding: "2px 9px",
                          borderRadius: "99px",
                          fontSize: "0.7rem",
                          fontWeight: 800,
                          background: "#e2e8f0",
                          color: "#0f172a",
                        }}
                      >
                        {v.type === "MOTOR" ? "Motor Matic" : "Mobil MPV"}
                      </span>
                      <span
                        style={{
                          padding: "2px 9px",
                          borderRadius: "99px",
                          fontSize: "0.72rem",
                          fontWeight: 800,
                          background: availableDaysCount > 0 ? "#d1fae5" : "#fee2e2",
                          color: availableDaysCount > 0 ? "#065f46" : "#991b1b",
                        }}
                      >
                        {availableDaysCount} dari {data.days_in_month} Hari Kosong
                      </span>
                    </div>
                    <div style={{ fontSize: "0.82rem", color: "#334155", marginTop: "3px" }}>
                      {v.type === "MOTOR" ? `${v.engine_cc ?? 125}cc` : `${v.seats} kursi`} &middot; Mitra {v.partner_name} &middot;{" "}
                      <strong>{idr(v.daily_rate_idr)}/hari</strong>
                    </div>
                  </div>
                  <Link
                    href="/kendaraan"
                    className="cta-btn"
                    style={{ display: "inline-flex", alignItems: "center", minHeight: "38px", fontSize: "0.82rem" }}
                  >
                    Pilih &amp; Sewa di Katalog →
                  </Link>
                </div>

                {/* Clear Day-by-Day Calendar Grid (1 .. 30/31) */}
                <div>
                  <div style={{ fontSize: "0.74rem", fontWeight: 700, color: "#475569", marginBottom: "6px" }}>
                    Tanggal pada Bulan {formatMonthLabelId(data.month)}:
                  </div>
                  <div className="schedule-day-grid" aria-label={`Kalender harian ${v.name}`}>
                    {dayCells.map(({ dayNum, matched }) => {
                      const st = matched ? blockStyle(matched.kind) : null;
                      return (
                        <div
                          key={dayNum}
                          className="schedule-day-cell"
                          title={
                            matched && st
                              ? `Tanggal ${dayNum}: ${st.label} (${formatShortDateId(matched.start_date)} s.d. ${formatShortDateId(matched.end_date)})`
                              : `Tanggal ${dayNum}: Kosong / Tersedia`
                          }
                          style={{
                            background: st ? st.cellBg : "#ecfdf5",
                            color: st ? st.cellColor : "#065f46",
                            border: `1.5px solid ${st ? st.cellBorder : "#34d399"}`,
                          }}
                        >
                          <span className="schedule-day-num">{dayNum}</span>
                          <span className="schedule-day-tag">
                            {matched
                              ? matched.kind === "CONFIRMED"
                                ? "ISI"
                                : matched.kind === "HOLD"
                                  ? "HOLD"
                                  : "SRV"
                              : "OK"}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Explicit Occupied Date Ranges */}
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                  {v.blocks.length === 0 ? (
                    <span
                      style={{
                        padding: "5px 12px",
                        borderRadius: "99px",
                        background: "#d1fae5",
                        border: "1px solid #34d399",
                        color: "#065f46",
                        fontSize: "0.78rem",
                        fontWeight: 700,
                      }}
                    >
                      ✓ Tersedia penuh sepanjang {formatMonthLabelId(data.month)}
                    </span>
                  ) : (
                    v.blocks.map((b) => {
                      const st = blockStyle(b.kind);
                      const days = diffDaysYmd(b.start_date, b.end_date);
                      return (
                        <span
                          key={b.id}
                          style={{
                            padding: "5px 12px",
                            borderRadius: "99px",
                            background: st.chipBg,
                            border: `1px solid ${st.chipBorder}`,
                            color: st.chipColor,
                            fontSize: "0.78rem",
                            fontWeight: 700,
                          }}
                        >
                          {st.label}: <strong>{formatShortDateId(b.start_date)}</strong> s.d.{" "}
                          <strong>{formatShortDateId(b.end_date)}</strong> ({days} hari)
                        </span>
                      );
                    })
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
