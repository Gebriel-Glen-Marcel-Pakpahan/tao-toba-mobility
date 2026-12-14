"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { compressImageFile, formatFileSize } from "@/lib/client-compress";
import { QrisSampleCard } from "@/components/QrisSampleCard";
import { fetchWithCustomerAuth } from "@/lib/client-auth";
import { formatAccBadge, formatDocType, formatRejectReason } from "@/lib/reject-reasons";
import { MAX_RENTAL_DAYS, calculateReturnPenalty } from "@/domain/pricing";
import { computeMaintenanceDays } from "@/domain/maintenance-buffer";

interface BookingDetail {
  id: string;
  code: string;
  status: string;
  status_reason: string | null;
  scheme: string;
  start_at: string;
  end_at: string;
  start_date: string;
  end_date: string;
  rental_days: number;
  pickup_point: string;
  created_at: string;
  confirmed_at: string | null;
  paid_at: string | null;
  customer: { full_name: string; email: string; phone: string };
  vehicle: {
    id: string;
    name: string;
    type: string;
    plate_no: string;
    seats: number;
    engine_cc: number | null;
    transmission: string | null;
    partner_name: string;
    photo: string | null;
  };
  vehicle_subtotal_idr: number;
  driver_subtotal_idr: number;
  discount_idr: number;
  total_idr: number;
  deposit_idr: number;
  voucher_url: string | null;
  voucher_qr_payload: string | null;
  voucher_qr_data_url: string | null;
  emergency_number: string;
  wa_admin_number: string;
  documents: Array<{
    id: string;
    doc_type: string;
    attempt_no: number;
    nik_masked: string | null;
    sim_class: string | null;
    sim_expiry: string | null;
    status: string;
    reject_reason_code: string | null;
    reject_note: string | null;
  }>;
  payments: Array<{
    id: string;
    external_id: string;
    method: string | null;
    amount_idr: number;
    status: string;
    expires_at: string;
    paid_at: string | null;
    payment_url: string;
  }>;
}

function idr(n: number): string {
  return `Rp${Math.trunc(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

export default function PesananDetailPage() {
  const params = useParams<{ id: string }>();
  const [booking, setBooking] = useState<BookingDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  // Re-upload state when DOKUMEN_DITOLAK
  const [reuploadFile, setReuploadFile] = useState<File | null>(null);
  const [reuploadStats, setReuploadStats] = useState<string | null>(null);
  const [reuploadNik, setReuploadNik] = useState("");
  const [reuploadSimExp, setReuploadSimExp] = useState("2029-12-31");

  // Return request state after CO (DIKONFIRMASI / BERJALAN)
  const [returnLocation, setReturnLocation] = useState("");
  const [returnNote, setReturnNote] = useState("");
  const [returnSubmitted, setReturnSubmitted] = useState(false);

  async function loadBooking() {
    setError(null);
    const token = localStorage.getItem("ttm_customer_token");
    if (token) {
      const res = await fetchWithCustomerAuth(`/api/v1/bookings/${params.id}`);
      const json = await res.json();
      if (res.ok) {
        setBooking(json.data);
        return;
      }
      if (res.status !== 401) {
        setError(json.error?.message ?? "Gagal memuat pesanan.");
        return;
      }
    }

    // Fallback to stored last booking lookup if session expired or not logged in
    try {
      const lastRaw = localStorage.getItem("ttm_last_booking");
      if (lastRaw) {
        const last = JSON.parse(lastRaw) as { id?: string; code?: string; contact?: string };
        if (last.code && last.contact && (!last.id || last.id === params.id)) {
          const qs = new URLSearchParams({ code: last.code, contact: last.contact });
          const lookRes = await fetch(`/api/v1/bookings/lookup?${qs.toString()}`);
          const lookJson = await lookRes.json();
          if (lookRes.ok && lookJson.data) {
            setBooking(lookJson.data);
            return;
          }
        }
      }
    } catch {
      // ignore fallback error
    }

    setError("Sesi masuk Anda telah berakhir. Silakan masuk kembali dengan akun pelanggan Anda untuk melihat bukti pemesanan.");
  }

  useEffect(() => {
    void loadBooking();
    const onAuth = () => void loadBooking();
    window.addEventListener("ttm-auth-change", onAuth);
    return () => window.removeEventListener("ttm-auth-change", onAuth);
  }, [params.id]);

  async function handleReturnRequest() {
    if (!booking) return;
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      const res = await fetchWithCustomerAuth(`/api/v1/bookings/${booking.id}/return-request`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          return_location: returnLocation.trim() || booking.pickup_point,
          note: returnNote.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error?.message ?? "Gagal mengirim konfirmasi pengembalian.");
        return;
      }
      setReturnSubmitted(true);
      setMsg(json.data?.message ?? "Konfirmasi pengembalian kendaraan terkirim ke admin.");
    } catch {
      setError("Koneksi terputus saat mengirim konfirmasi pengembalian.");
    } finally {
      setBusy(false);
    }
  }

  async function handleReupload(docType: string) {
    if (!booking || !reuploadFile) {
      setError("Pilih berkas foto pengganti terlebih dahulu.");
      return;
    }
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append("doc_type", docType);
      if (docType === "KTP") fd.append("nik", reuploadNik.trim());
      if (docType === "SIM") {
        fd.append("sim_class", booking.vehicle.type === "MOTOR" ? "C" : "A");
        fd.append("sim_expiry", reuploadSimExp);
      }
      fd.append("file", reuploadFile);

      const res = await fetchWithCustomerAuth(`/api/v1/bookings/${booking.id}/documents`, {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error?.message ?? "Gagal mengunggah ulang dokumen.");
        return;
      }
      setReuploadFile(null);
      setReuploadStats(null);
      setMsg(`${formatDocType(docType)} berhasil diunggah ulang dan dikirim kembali untuk verifikasi ACC admin.`);
      await loadBooking();
    } catch {
      setError("Koneksi terputus saat mengunggah ulang.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCancel() {
    if (!booking) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetchWithCustomerAuth(`/api/v1/bookings/${booking.id}/cancel`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ reason: "Dibatalkan oleh penyewa" }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error?.message ?? "Pembatalan gagal.");
        return;
      }
      setMsg(
        json.data.refund
          ? `Pesanan dibatalkan. Refund diajukan: ${idr(json.data.refund.total_idr)} (${json.data.refund.policy}).`
          : "Pesanan dibatalkan."
      );
      await loadBooking();
    } finally {
      setBusy(false);
    }
  }

  const activePayment = booking?.payments.find((p) => p.status === "PENDING");
  const settledPayment = booking?.payments.find((p) => p.status === "PAID");
  const badge = booking ? formatAccBadge(booking.status) : null;
  const rejectedDoc = booking?.documents.find((d) => d.status === "REJECTED");

  return (
    <div className="container" style={{ padding: "28px 16px 64px" }}>
      <article className="glass-panel-light" style={{ padding: "26px", maxWidth: "740px", margin: "0 auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px", flexWrap: "wrap" }}>
          <div>
            <div style={{ fontSize: "0.76rem", fontWeight: 800, color: "#0e8fa6", letterSpacing: "0.06em" }}>
              BUKTI PEMESANAN RESMI &middot; TAO TOBA MOBILITY
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", marginTop: "4px" }}>
              <h1 style={{ fontSize: "1.55rem", fontWeight: 800, fontFamily: "monospace" }}>
                {booking ? booking.code : "Detail Pesanan"}
              </h1>
              {booking && (
                <button
                  type="button"
                  className="secondary-btn no-print"
                  style={{ minHeight: "32px", padding: "0 12px", fontSize: "0.76rem" }}
                  onClick={() => {
                    void navigator.clipboard?.writeText(booking.code);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }}
                >
                  {copied ? "✓ Tersalin" : "Salin Kode"}
                </button>
              )}
            </div>
          </div>
          <div className="no-print" style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <Link href="/pesanan" className="secondary-btn" style={{ display: "inline-flex", alignItems: "center" }}>
              ← Pesanan Saya
            </Link>
            {booking && (
              <button type="button" className="cta-btn" onClick={() => window.print()}>
                Cetak / Simpan PDF
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="error-box" style={{ marginTop: "14px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            <span>⚠ {error}</span>
            {!booking && (
              <button
                type="button"
                className="cta-btn"
                style={{ minHeight: "36px", fontSize: "0.82rem" }}
                onClick={() => window.dispatchEvent(new Event("ttm-open-auth"))}
              >
                Masuk Akun Pelanggan
              </button>
            )}
          </div>
        )}
        {msg && <div className="info-box" style={{ marginTop: "14px" }}>✓ {msg}</div>}

        {booking && badge && (
          <div style={{ display: "grid", gap: "16px", marginTop: "18px" }}>
            {/* Status ACC Banner */}
            <div
              className={badge.tone === "bad" ? "error-box" : "info-box"}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "8px",
              }}
            >
              <div>
                <div style={{ fontSize: "0.78rem", fontWeight: 700, opacity: 0.85 }}>STATUS ACC PESANAN</div>
                <div style={{ fontSize: "1.05rem", fontWeight: 800 }}>
                  {badge.tone === "ok" ? "✓ " : badge.tone === "warn" ? "⏳ " : "✕ "}
                  {badge.label}
                </div>
                {booking.status === "MENUNGGU_VERIFIKASI" && (
                  <div style={{ fontSize: "0.82rem", marginTop: "4px" }}>
                    Admin sedang mengecek bukti transfer QRIS dan dokumen Anda (SLA maks. 2 jam pada 07.00–21.00 WIB).
                  </div>
                )}
                {booking.confirmed_at && (
                  <div style={{ fontSize: "0.8rem", marginTop: "4px" }}>
                    Di-ACC &amp; Dikonfirmasi pada: <strong>{booking.confirmed_at}</strong>
                  </div>
                )}
              </div>
              <button
                type="button"
                className="secondary-btn no-print"
                style={{ minHeight: "36px", fontSize: "0.8rem" }}
                onClick={() => void loadBooking()}
              >
                Segarkan Status
              </button>
            </div>

            {/* Official QR E-Voucher embedded directly once ACC */}
            {booking.voucher_qr_data_url && booking.voucher_qr_payload && (
              <section
                className="glass-subcard voucher-qr-box"
                style={{
                  border: "1.5px solid rgba(14, 143, 166, 0.55)",
                }}
              >
                <img
                  src={booking.voucher_qr_data_url}
                  alt={`QR Bukti Pemesanan ${booking.code}`}
                  width={150}
                  height={150}
                  style={{ borderRadius: "10px", border: "4px solid #fff", boxShadow: "0 6px 18px rgba(0,0,0,0.12)" }}
                />
                <div style={{ display: "grid", gap: "6px" }}>
                  <div style={{ fontSize: "0.76rem", fontWeight: 800, color: "#0f766e" }}>
                    E-VOUCHER &amp; BUKTI SERAH TERIMA RESMI
                  </div>
                  <div style={{ fontSize: "0.92rem", fontWeight: 700 }}>
                    Tunjukkan kode unik <code>{booking.code}</code> &amp; QR ini ke petugas saat pengambilan kendaraan.
                  </div>
                  <code style={{ fontSize: "0.72rem", color: "#475569", wordBreak: "break-all" }}>
                    {booking.voucher_qr_payload}
                  </code>
                  {booking.voucher_url && (
                    <div className="no-print" style={{ marginTop: "4px" }}>
                      <Link
                        href={booking.voucher_url}
                        className="cta-btn"
                        style={{ display: "inline-flex", alignItems: "center", minHeight: "38px", fontSize: "0.84rem" }}
                      >
                        Buka Halaman E-Voucher Penuh
                      </Link>
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* Complete Vehicle & Booking Proof Grid */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "12px" }}>
              <section className="glass-subcard" style={{ padding: "16px", display: "grid", gap: "6px", fontSize: "0.88rem" }}>
                <h2 style={{ fontSize: "0.95rem", fontWeight: 800, color: "#0b2545", marginBottom: "2px" }}>
                  Detail Kendaraan &amp; Mitra
                </h2>
                <div><strong>Armada:</strong> {booking.vehicle.name} ({booking.vehicle.type})</div>
                <div><strong>Nomor Polisi (Plat):</strong> <span style={{ fontFamily: "monospace", fontWeight: 800 }}>{booking.vehicle.plate_no}</span></div>
                <div><strong>Spesifikasi:</strong> {booking.vehicle.seats} kursi &middot; {booking.vehicle.engine_cc ?? "-"}cc &middot; {booking.vehicle.transmission ?? "-"}</div>
                <div><strong>Mitra Penyedia:</strong> {booking.vehicle.partner_name}</div>
                <div><strong>Skema Sewa:</strong> {booking.scheme === "DENGAN_SOPIR" ? "Dengan Sopir" : "Lepas Kunci"}</div>
              </section>

              <section className="glass-subcard" style={{ padding: "16px", display: "grid", gap: "6px", fontSize: "0.88rem" }}>
                <h2 style={{ fontSize: "0.95rem", fontWeight: 800, color: "#0b2545", marginBottom: "2px" }}>
                  Penyewa &amp; Jadwal Serah Terima
                </h2>
                <div><strong>Nama Penyewa:</strong> {booking.customer.full_name}</div>
                <div><strong>WhatsApp:</strong> {booking.customer.phone}</div>
                <div><strong>Email:</strong> {booking.customer.email}</div>
                <div><strong>Waktu Ambil:</strong> {booking.start_at}</div>
                <div><strong>Waktu Kembali:</strong> {booking.end_at} ({booking.rental_days} hari)</div>
                <div><strong>Titik Temu:</strong> {booking.pickup_point}</div>
              </section>
            </div>

            {/* Payment & Deposit Breakdown */}
            <section className="glass-subcard" style={{ padding: "16px", display: "grid", gap: "6px", fontSize: "0.9rem" }}>
              <h2 style={{ fontSize: "0.95rem", fontWeight: 800, color: "#0b2545", marginBottom: "2px" }}>
                Rincian Pembayaran &amp; Deposit
              </h2>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span>Subtotal Kendaraan ({booking.rental_days} hari)</span>
                <strong>{idr(booking.vehicle_subtotal_idr)}</strong>
              </div>
              {booking.driver_subtotal_idr > 0 && (
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Subtotal Jasa Sopir</span>
                  <strong>{idr(booking.driver_subtotal_idr)}</strong>
                </div>
              )}
              {booking.discount_idr > 0 && (
                <div style={{ display: "flex", justifyContent: "space-between", color: "#0f766e" }}>
                  <span>Diskon</span>
                  <strong>-{idr(booking.discount_idr)}</strong>
                </div>
              )}
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span>Deposit Refundable (dikembalikan setelah selesai)</span>
                <strong>{idr(booking.deposit_idr)}</strong>
              </div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  paddingTop: "8px",
                  marginTop: "4px",
                  borderTop: "1px solid rgba(15,23,42,0.14)",
                  fontSize: "1rem",
                }}
              >
                <strong>Total Tagihan (Sewa + Deposit)</strong>
                <strong>{idr(booking.total_idr + booking.deposit_idr)}</strong>
              </div>
              <div style={{ fontSize: "0.82rem", color: "#334155", marginTop: "4px" }}>
                Metode: <strong>{settledPayment?.method ?? "QRIS"}</strong> &middot; Status Pembayaran:{" "}
                <strong style={{ color: settledPayment ? "#0f766e" : "#92400e" }}>
                  {settledPayment ? `LUNAS (${settledPayment.paid_at})` : "Menunggu Verifikasi Bukti Transfer Admin"}
                </strong>
              </div>
            </section>

            {/* Return System Panel after CO (DIKONFIRMASI / BERJALAN / SELESAI) */}
            {(booking.status === "DIKONFIRMASI" || booking.status === "BERJALAN" || booking.status === "SELESAI") && (() => {
              const perDayIdr = Math.round(booking.total_idr / Math.max(1, booking.rental_days));
              const extraDays = Math.max(0, booking.rental_days - 2);
              const penalty = calculateReturnPenalty({
                endAtIso: booking.end_at,
                dailyRateIdr: perDayIdr,
              });
              const maintDays = computeMaintenanceDays({
                rentalDays: booking.rental_days,
                vehicleType: booking.vehicle.type === "MPV" ? "MPV" : "MOTOR",
              });
              const remDays = Math.floor(penalty.remainingMs / 86_400_000);
              const remHours = Math.floor((penalty.remainingMs % 86_400_000) / 3_600_000);
              return (
                <section
                  className="glass-subcard"
                  style={{
                    padding: "16px",
                    display: "grid",
                    gap: "10px",
                    border: "1.5px solid rgba(14, 143, 166, 0.4)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                    <h2 style={{ fontSize: "0.96rem", fontWeight: 800, color: "#0b2545" }}>
                      Sistem Pengembalian Kendaraan
                    </h2>
                    <span
                      style={{
                        padding: "3px 10px",
                        borderRadius: "99px",
                        fontSize: "0.75rem",
                        fontWeight: 800,
                        background:
                          booking.status === "SELESAI"
                            ? "rgba(20, 184, 166, 0.16)"
                            : penalty.status === "LATE"
                              ? "rgba(220, 38, 38, 0.15)"
                              : "rgba(14, 165, 233, 0.16)",
                        color:
                          booking.status === "SELESAI"
                            ? "#0f766e"
                            : penalty.status === "LATE"
                              ? "#b91c1c"
                              : "#0369a1",
                      }}
                    >
                      {booking.status === "SELESAI"
                        ? "Unit Sudah Dikembalikan"
                        : penalty.status === "LATE"
                          ? `Terlambat ${penalty.billableLateHours} jam`
                          : penalty.remainingMs > 0
                            ? `Sisa ${remDays} hari ${remHours} jam`
                            : "Jatuh tempo hari ini"}
                    </span>
                  </div>

                  <div style={{ fontSize: "0.86rem", color: "#1e293b", display: "grid", gap: "4px" }}>
                    <div>
                      <strong>Batas Pengembalian:</strong> {booking.end_at} (durasi {booking.rental_days} hari, maks. {MAX_RENTAL_DAYS} hari)
                    </div>
                    {extraDays > 0 && (
                      <div style={{ color: "#0369a1", fontWeight: 600 }}>
                        Rincian &gt; 2 hari: tambahan {extraDays} hari (+{idr(extraDays * perDayIdr)}) sudah termasuk dalam total sewa.
                      </div>
                    )}
                    <div>
                      <strong>Toleransi Keterlambatan:</strong> 60 menit gratis; lewat 60 menit dikenakan 10% tarif harian per jam (maks. 1 hari tarif/24 jam).
                    </div>
                    {booking.status !== "SELESAI" && penalty.lateFeeIdr > 0 && (
                      <div style={{ color: "#b91c1c", fontWeight: 700 }}>
                        Estimasi denda keterlambatan saat ini: {idr(penalty.lateFeeIdr)}
                      </div>
                    )}
                    <div style={{ fontSize: "0.8rem", color: "#475569" }}>
                      Setelah dikembalikan, deposit refundable {idr(booking.deposit_idr)} diproses kembali dan unit masuk perawatan otomatis {maintDays} hari.
                    </div>
                  </div>

                  {booking.status !== "SELESAI" && (
                    <div className="no-print" style={{ display: "grid", gap: "8px", paddingTop: "6px", borderTop: "1px solid rgba(15,23,42,0.12)" }}>
                      <div className="form-two-col">
                        <input
                          className="solid-input"
                          placeholder={`Lokasi pengembalian (default: ${booking.pickup_point})`}
                          value={returnLocation}
                          onChange={(e) => setReturnLocation(e.target.value)}
                        />
                        <input
                          className="solid-input"
                          placeholder="Catatan kondisi / jam tiba (opsional)"
                          value={returnNote}
                          onChange={(e) => setReturnNote(e.target.value)}
                        />
                      </div>
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                        <button
                          type="button"
                          className="cta-btn"
                          disabled={busy || returnSubmitted}
                          onClick={handleReturnRequest}
                        >
                          {busy
                            ? "Mengirim..."
                            : returnSubmitted
                              ? "Konfirmasi Pengembalian Terkirim"
                              : "Konfirmasi Siap Kembalikan Kendaraan"}
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              );
            })()}

            {/* Re-upload Panel when Admin Rejected a Document */}
            {booking.status === "DOKUMEN_DITOLAK" && rejectedDoc && (
              <section className="error-box no-print" style={{ display: "grid", gap: "12px" }}>
                <div>
                  <strong>⚠ {formatDocType(rejectedDoc.doc_type)} Ditolak oleh Admin</strong>
                  <div style={{ marginTop: "4px" }}>
                    Alasan: <strong>{formatRejectReason(rejectedDoc.reject_reason_code)}</strong>
                    {rejectedDoc.reject_note && rejectedDoc.reject_note !== formatRejectReason(rejectedDoc.reject_reason_code)
                      ? ` — ${rejectedDoc.reject_note}`
                      : ""}
                  </div>
                </div>

                {rejectedDoc.doc_type === "BUKTI_TRANSFER" && (
                  <QrisSampleCard
                    bookingCode={booking.code}
                    payableIdr={booking.total_idr + booking.deposit_idr}
                    rentalIdr={booking.total_idr}
                    depositIdr={booking.deposit_idr}
                  />
                )}

                {rejectedDoc.doc_type === "KTP" && (
                  <div className="field-group">
                    <label htmlFor="re-nik" className="field-label-dark">NIK 16 Digit</label>
                    <input
                      id="re-nik"
                      className="solid-input"
                      maxLength={16}
                      placeholder="1206010101940001"
                      value={reuploadNik}
                      onChange={(e) => setReuploadNik(e.target.value.replace(/\D/g, "").slice(0, 16))}
                    />
                  </div>
                )}

                {rejectedDoc.doc_type === "SIM" && (
                  <div className="field-group">
                    <label htmlFor="re-sim-exp" className="field-label-dark">Masa Berlaku SIM</label>
                    <input
                      id="re-sim-exp"
                      type="date"
                      className="solid-input"
                      value={reuploadSimExp}
                      onChange={(e) => setReuploadSimExp(e.target.value)}
                    />
                  </div>
                )}

                <div className="field-group">
                  <label htmlFor="re-file" className="field-label-dark">
                    Unggah Ulang {formatDocType(rejectedDoc.doc_type)} (JPEG/PNG)
                  </label>
                  <input
                    id="re-file"
                    type="file"
                    accept="image/jpeg,image/png"
                    className="solid-input"
                    onChange={async (e) => {
                      const raw = e.target.files?.[0];
                      if (!raw) return;
                      const res = await compressImageFile(raw);
                      setReuploadFile(res.file);
                      setReuploadStats(`Dikompres otomatis: ${formatFileSize(res.originalBytes)} → ${formatFileSize(res.compressedBytes)}`);
                    }}
                  />
                  {reuploadStats && <span className="compress-badge">✓ {reuploadStats}</span>}
                </div>

                <button
                  type="button"
                  className="cta-btn"
                  disabled={busy || !reuploadFile}
                  onClick={() => void handleReupload(rejectedDoc.doc_type)}
                >
                  {busy ? "Mengunggah ulang..." : `Kirim Ulang ${formatDocType(rejectedDoc.doc_type)}`}
                </button>
              </section>
            )}

            {/* Legacy gateway link fallback if applicable */}
            {activePayment && booking.status === "MENUNGGU_PEMBAYARAN" && (
              <Link
                href={`/bayar/${encodeURIComponent(activePayment.external_id)}`}
                className="cta-btn no-print"
                style={{ display: "inline-flex", alignItems: "center", justifyContent: "center" }}
              >
                Bayar Sekarang ({idr(activePayment.amount_idr)})
              </Link>
            )}

            {/* Document & Transfer Proof Status List */}
            <section>
              <h2 style={{ fontSize: "0.98rem", fontWeight: 800, marginBottom: "8px" }}>
                Kelengkapan Dokumen &amp; Bukti Pembayaran
              </h2>
              <div style={{ display: "grid", gap: "8px" }}>
                {booking.documents.map((d) => (
                  <div
                    key={d.id}
                    className="glass-subcard"
                    style={{
                      padding: "10px 14px",
                      fontSize: "0.88rem",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: "8px",
                    }}
                  >
                    <div>
                      <strong>{formatDocType(d.doc_type)}</strong> (Unggahan #{d.attempt_no})
                      {d.nik_masked && <span> &middot; NIK {d.nik_masked}</span>}
                      {d.sim_class && <span> &middot; SIM {d.sim_class}</span>}
                      {d.reject_reason_code && (
                        <div style={{ color: "#b91c1c", fontSize: "0.82rem", marginTop: "2px" }}>
                          Alasan ditolak: {formatRejectReason(d.reject_reason_code)}
                          {d.reject_note && d.reject_note !== formatRejectReason(d.reject_reason_code)
                            ? ` — ${d.reject_note}`
                            : ""}
                        </div>
                      )}
                    </div>
                    <strong style={{ color: d.status === "APPROVED" ? "#0f766e" : d.status === "REJECTED" ? "#b91c1c" : "#92400e" }}>
                      {d.status === "APPROVED" ? "✓ DI-ACC" : d.status === "REJECTED" ? "✕ DITOLAK" : "⏳ DIPERIKSA"}
                    </strong>
                  </div>
                ))}
              </div>
            </section>

            {/* Support & Emergency Footer */}
            <div
              className="glass-subcard"
              style={{
                padding: "12px 14px",
                fontSize: "0.84rem",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "8px",
              }}
            >
              <div>
                <strong>Darurat Lapangan 24 Jam:</strong>{" "}
                <span style={{ color: "#be123c", fontWeight: 800 }}>+{booking.emergency_number}</span>
              </div>
              <a
                href={`https://wa.me/${booking.wa_admin_number}?text=${encodeURIComponent(`Halo admin Tao Toba Mobility, saya ingin menanyakan pesanan ${booking.code}`)}`}
                target="_blank"
                rel="noreferrer"
                className="secondary-btn no-print"
                style={{ display: "inline-flex", alignItems: "center", minHeight: "36px", fontSize: "0.82rem" }}
              >
                Hubungi Admin WhatsApp
              </a>
            </div>

            {["DRAFT", "MENUNGGU_VERIFIKASI", "DOKUMEN_DITOLAK", "MENUNGGU_PEMBAYARAN", "DIKONFIRMASI"].includes(
              booking.status
            ) && (
              <button type="button" className="danger-btn no-print" disabled={busy} onClick={handleCancel}>
                {busy ? "Memproses pembatalan..." : "Batalkan Pesanan (BR-13)"}
              </button>
            )}
          </div>
        )}
      </article>
    </div>
  );
}
