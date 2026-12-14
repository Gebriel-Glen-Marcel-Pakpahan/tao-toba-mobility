"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import type { CatalogVehicle } from "./BookingWizard";
import { diffDaysYmd, formatShortDateId } from "@/lib/schedule-utils";
import { MAX_RENTAL_DAYS, computeExtraDaysBreakdown } from "@/domain/pricing";
import { addDaysYmd, computeMaintenanceDays } from "@/domain/maintenance-buffer";

interface VehicleDetailExtra {
  required_sim: string;
  fuel_policy: string;
  route_recommendation: string;
  facilities: string[];
  rating_avg: number | null;
  rating_count: number;
  available_for_requested: boolean;
  upcoming_blocks: Array<{
    id: string;
    kind: "HOLD" | "CONFIRMED" | "MAINTENANCE";
    start_date: string;
    end_date: string;
  }>;
  next_available: {
    next_start_date: string;
    next_end_date: string;
    maintenance_window: {
      start_date: string;
      end_date: string;
      days: 1 | 2;
      reason: string;
    } | null;
  } | null;
}

function idr(n: number): string {
  return `Rp${Math.trunc(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

export function VehicleDetailBubble(props: {
  vehicle: CatalogVehicle;
  startDate: string;
  rentalDays: number;
  scheme: "LEPAS_KUNCI" | "DENGAN_SOPIR";
  onClose: () => void;
  onRentNow: (vehicle: CatalogVehicle) => void;
  onBookNextSlot: (vehicle: CatalogVehicle, nextStart: string, nextEnd: string) => void;
}) {
  const [extra, setExtra] = useState<VehicleDetailExtra | null>(null);
  const [loading, setLoading] = useState(true);
  const [slotDays, setSlotDays] = useState<number>(
    Math.min(MAX_RENTAL_DAYS, Math.max(1, props.rentalDays || 1))
  );

  useEffect(() => {
    setSlotDays(Math.min(MAX_RENTAL_DAYS, Math.max(1, props.rentalDays || 1)));
  }, [props.rentalDays]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") props.onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [props]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const days = Math.min(MAX_RENTAL_DAYS, Math.max(1, slotDays));
    const qs = new URLSearchParams({ start_date: props.startDate, days: String(days) });
    fetch(`/api/v1/vehicles/${props.vehicle.id}?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (active && json?.data) {
          setExtra({
            required_sim: json.data.required_sim,
            fuel_policy: json.data.fuel_policy,
            route_recommendation: json.data.route_recommendation,
            facilities: json.data.facilities ?? [],
            rating_avg: json.data.rating_avg ?? null,
            rating_count: json.data.rating_count ?? 0,
            available_for_requested:
              typeof json.data.available_for_requested === "boolean"
                ? json.data.available_for_requested
                : props.vehicle.available,
            upcoming_blocks: json.data.upcoming_blocks ?? [],
            next_available: json.data.next_available ?? null,
          });
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [props.vehicle.id, props.startDate, slotDays, props.vehicle.available]);

  const v = props.vehicle;
  const isCurrentlyAvailable = extra ? extra.available_for_requested : v.available;
  const effectivePerDay =
    v.daily_rate_idr + (props.scheme === "DENGAN_SOPIR" && v.type === "MPV" ? v.driver_daily_idr : 0);
  const activeDays = Math.min(MAX_RENTAL_DAYS, Math.max(1, isCurrentlyAvailable ? props.rentalDays : slotDays));
  const estimatedRental = effectivePerDay * activeDays;
  const fallbackFacilities =
    v.type === "MOTOR"
      ? ["2 Helm SNI", "Jas Hujan", "Kotak P3K", "Kunci Ganda", "STNK Aktif"]
      : ["AC Double Blower", "Audio & Charger USB", "Kotak P3K", "Bagasi Keluarga", "STNK Aktif"];

  const facilities = extra?.facilities ?? fallbackFacilities;
  const requiredSim = extra?.required_sim ?? (v.type === "MOTOR" ? "SIM C" : "SIM A");

  const nextStart = extra?.next_available?.next_start_date ?? null;
  const nextEnd = nextStart ? addDaysYmd(nextStart, slotDays) : null;

  const bubble = (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vehicle-bubble-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) props.onClose();
      }}
    >
      <div className="glass-panel-light detail-bubble">
        {/* Hero photo with badges */}
        <div
          style={{
            position: "relative",
            height: "190px",
            borderRadius: "20px",
            overflow: "hidden",
            border: "1px solid rgba(255,255,255,0.8)",
            marginBottom: "12px",
          }}
        >
          <img
            src={v.photos[0] ?? "/images/motor-vario-cbs.webp"}
            alt={v.name}
            style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
          />
          <span
            style={{
              position: "absolute",
              top: "10px",
              left: "10px",
              padding: "4px 12px",
              borderRadius: "99px",
              background: "rgba(11, 37, 69, 0.78)",
              backdropFilter: "blur(10px)",
              color: "#ffffff",
              fontSize: "0.74rem",
              fontWeight: 800,
              letterSpacing: "0.04em",
            }}
          >
            {v.type === "MOTOR" ? "MOTOR MATIC" : "MOBIL MPV"}
          </span>
          <span className={`status-badge ${isCurrentlyAvailable ? "ok" : "busy"}`}>
            {isCurrentlyAvailable ? "Tersedia" : "Terpakai di Tanggal Ini"}
          </span>
        </div>

        {/* Title & close */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "10px" }}>
          <div>
            <h2 id="vehicle-bubble-title" style={{ fontSize: "1.3rem", fontWeight: 800, lineHeight: 1.2 }}>
              {v.name}
            </h2>
            <p style={{ fontSize: "0.84rem", color: "#334155", marginTop: "3px" }}>
              Mitra <strong>{v.partner_name}</strong>
              {extra?.rating_avg ? ` · Rating ${extra.rating_avg}/5 (${extra.rating_count} ulasan)` : " · Unit terverifikasi"}
            </p>
          </div>
          <button
            type="button"
            className="secondary-btn"
            style={{ minHeight: "36px", padding: "0 14px", fontSize: "0.82rem" }}
            onClick={props.onClose}
            aria-label="Tutup detail kendaraan"
          >
            Tutup
          </button>
        </div>

        {/* 4-tile spec grid */}
        <div className="spec-grid" style={{ marginTop: "10px" }}>
          <div className="spec-tile">
            <div className="spec-tile-label">Mesin</div>
            <div className="spec-tile-value">{v.engine_cc ?? (v.type === "MOTOR" ? 125 : 1496)}cc</div>
          </div>
          <div className="spec-tile">
            <div className="spec-tile-label">Kapasitas</div>
            <div className="spec-tile-value">{v.seats} Orang</div>
          </div>
          <div className="spec-tile">
            <div className="spec-tile-label">Transmisi</div>
            <div className="spec-tile-value">{v.transmission ?? "MATIC"}</div>
          </div>
          <div className="spec-tile">
            <div className="spec-tile-label">Syarat SIM</div>
            <div className="spec-tile-value">{requiredSim}</div>
          </div>
        </div>

        {/* Route recommendation & facilities */}
        <div className="glass-subcard" style={{ padding: "12px 14px", marginTop: "12px", display: "grid", gap: "8px" }}>
          <div style={{ fontSize: "0.84rem", color: "#0f172a", lineHeight: 1.48 }}>
            <strong>Rekomendasi rute:</strong>{" "}
            {extra?.route_recommendation ??
              (v.type === "MOTOR"
                ? "Cocok untuk keliling Parapat, Tomok, Tuktuk Siadong, dan Pangururan."
                : "Cocok untuk perjalanan keluarga ke Parapat, Balige, Bukit Holbung, dan Tele.")}
          </div>
          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
            {facilities.map((item) => (
              <span
                key={item}
                style={{
                  padding: "4px 10px",
                  borderRadius: "99px",
                  background: "rgba(0, 122, 255, 0.1)",
                  border: "1px solid rgba(0, 122, 255, 0.24)",
                  color: "#0062d6",
                  fontSize: "0.76rem",
                  fontWeight: 700,
                }}
              >
                {item}
              </span>
            ))}
          </div>
          <div style={{ fontSize: "0.78rem", color: "#475569" }}>
            {extra?.fuel_policy ?? "BBM ditanggung penyewa, dikembalikan minimal setara level awal."}
          </div>
        </div>

        {/* Rates & Deposit */}
        <div className="glass-subcard" style={{ padding: "12px 14px", marginTop: "12px", display: "grid", gap: "5px", fontSize: "0.86rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span>Tarif sewa kendaraan</span>
            <strong>{idr(v.daily_rate_idr)} / hari</strong>
          </div>
          {v.type === "MPV" && (
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>Opsi tambahan sopir lokal</span>
              <strong>+{idr(v.driver_daily_idr)} / hari</strong>
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span>Deposit refundable (dikembalikan selesai sewa)</span>
            <strong>{idr(v.deposit_idr)}</strong>
          </div>
          {activeDays >= 1 && (() => {
            const br = computeExtraDaysBreakdown({
              rentalDays: activeDays,
              vehicleDailyIdr: v.daily_rate_idr,
              driverDailyIdr: v.driver_daily_idr,
              scheme: v.type === "MPV" ? props.scheme : "LEPAS_KUNCI",
            });
            const maintDays = computeMaintenanceDays({
              rentalDays: activeDays,
              vehicleType: v.type,
            });
            return (
              <div
                style={{
                  display: "grid",
                  gap: "4px",
                  paddingTop: "6px",
                  marginTop: "4px",
                  borderTop: "1px solid rgba(15, 23, 42, 0.14)",
                }}
              >
                {br.extraDaysOver2 > 0 && (
                  <>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.82rem", color: "#334155" }}>
                      <span>Dasar {br.baseDays} hari ({idr(br.perDayIdr)}/hari)</span>
                      <span>{idr(br.baseAmountIdr)}</span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.82rem", color: "#0369a1", fontWeight: 700 }}>
                      <span>Tambahan {br.extraDaysOver2} hari (&gt; 2 hari)</span>
                      <span>+{idr(br.extraAmountOver2Idr)}</span>
                    </div>
                  </>
                )}
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Estimasi sewa ({activeDays} hari · maks. {MAX_RENTAL_DAYS} hari)</span>
                  <strong style={{ color: "#0062d6" }}>{idr(estimatedRental)}</strong>
                </div>
                <div style={{ fontSize: "0.76rem", color: "#475569" }}>
                  Jadwal perawatan pasca kembali: <strong>{maintDays} hari</strong> (otomatis setelah pengembalian)
                </div>
              </div>
            );
          })()}
        </div>

        {/* Upcoming occupied schedule blocks & Post-Maintenance Next Slot Booking */}
        <div className="glass-subcard" style={{ padding: "12px 14px", marginTop: "12px", display: "grid", gap: "8px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
            <strong style={{ fontSize: "0.86rem" }}>Jadwal Pemakaian &amp; Perawatan</strong>
            <Link href="/jadwal" style={{ fontSize: "0.78rem", fontWeight: 700, color: "#007aff", textDecoration: "underline" }}>
              Buka kalender penuh
            </Link>
          </div>
          {loading ? (
            <span style={{ fontSize: "0.8rem", color: "#475569" }}>Memeriksa jadwal unit...</span>
          ) : extra && extra.upcoming_blocks.length > 0 ? (
            <div style={{ display: "grid", gap: "8px" }}>
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                {extra.upcoming_blocks.map((b) => (
                  <span
                    key={b.id}
                    style={{
                      padding: "4px 10px",
                      borderRadius: "99px",
                      background: b.kind === "CONFIRMED" ? "rgba(14, 165, 233, 0.16)" : b.kind === "HOLD" ? "rgba(245, 158, 11, 0.18)" : "rgba(225, 29, 72, 0.15)",
                      border: "1px solid rgba(15, 23, 42, 0.14)",
                      color: "#0b2545",
                      fontSize: "0.76rem",
                      fontWeight: 700,
                    }}
                  >
                    {b.kind === "MAINTENANCE" ? "Perawatan: " : "Terpakai: "}
                    {formatShortDateId(b.start_date)} s.d. {formatShortDateId(b.end_date)} ({diffDaysYmd(b.start_date, b.end_date)} hari)
                  </span>
                ))}
              </div>

              {!isCurrentlyAvailable && nextStart && nextEnd && (
                <div
                  style={{
                    padding: "10px 12px",
                    borderRadius: "12px",
                    background: "#f0fdfa",
                    border: "1.5px solid #14b8a6",
                    color: "#0f172a",
                    fontSize: "0.8rem",
                    display: "grid",
                    gap: "8px",
                  }}
                >
                  {extra.next_available?.maintenance_window && (
                    <div style={{ color: "#881337", fontSize: "0.76rem" }}>
                      <strong>Jadwal Perawatan ({extra.next_available.maintenance_window.days} hari):</strong>{" "}
                      {formatShortDateId(extra.next_available.maintenance_window.start_date)} s.d.{" "}
                      {formatShortDateId(extra.next_available.maintenance_window.end_date)} ({extra.next_available.maintenance_window.reason}).
                    </div>
                  )}
                  <div style={{ color: "#0f766e", fontWeight: 800, fontSize: "0.84rem" }}>
                    ✓ Unit Bisa Dibooking Setelah Pemakaian &amp; Perawatan:
                    <br />
                    Mulai {formatShortDateId(nextStart)} s.d. {formatShortDateId(nextEnd)} ({slotDays} hari)
                  </div>

                  {/* Allow user to pick duration 1..5 days for the post-maintenance booking */}
                  <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                    <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "#334155" }}>Pilih Durasi Sewa:</span>
                    {[1, 2, 3, 4, 5].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setSlotDays(d)}
                        className={`duration-pill ${slotDays === d ? "active" : ""}`}
                      >
                        {d} Hari
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <span style={{ fontSize: "0.8rem", color: "#0f766e", fontWeight: 600 }}>
              Belum ada jadwal terisi. Unit tersedia untuk dipesan.
            </span>
          )}
        </div>

        {/* Actions */}
        <div style={{ display: "flex", gap: "10px", marginTop: "12px", flexWrap: "wrap" }}>
          {isCurrentlyAvailable ? (
            <button
              type="button"
              className="cta-btn"
              style={{ flex: "1 1 200px" }}
              disabled={props.rentalDays < 1}
              onClick={() => props.onRentNow({ ...v, available: true })}
            >
              Sewa Unit Ini Sekarang ({formatShortDateId(props.startDate)})
            </button>
          ) : nextStart && nextEnd ? (
            <button
              type="button"
              className="cta-btn"
              style={{ flex: "1 1 220px" }}
              onClick={() => props.onBookNextSlot({ ...v, available: true }, nextStart, nextEnd)}
            >
              Booking Mulai {formatShortDateId(nextStart)} s.d. {formatShortDateId(nextEnd)} →
            </button>
          ) : (
            <button type="button" className="cta-btn" style={{ flex: "1 1 200px" }} disabled>
              Memeriksa Jadwal Berikutnya...
            </button>
          )}
          <button type="button" className="secondary-btn" onClick={props.onClose}>
            Tutup
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(bubble, document.body) : null;
}
