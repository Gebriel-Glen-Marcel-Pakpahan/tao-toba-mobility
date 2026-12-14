"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { fetchWithCustomerAuth } from "@/lib/client-auth";
import { formatAccBadge, formatDocType, formatRejectReason } from "@/lib/reject-reasons";

interface CustomerBookingSummary {
  id: string;
  code: string;
  status: string;
  status_reason: string | null;
  scheme: string;
  start_at: string;
  end_at: string;
  rental_days: number;
  pickup_point: string;
  total_idr: number;
  deposit_idr: number;
  voucher_url: string | null;
  confirmed_at: string | null;
  created_at: string;
  vehicle: {
    name: string;
    type: string;
    plate_no: string;
    photo: string | null;
    partner_name: string;
  };
  documents: Array<{
    id: string;
    doc_type: string;
    status: string;
    reject_reason_code: string | null;
    reject_note: string | null;
  }>;
}

function idr(n: number): string {
  return `Rp${Math.trunc(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

export default function PesananListPage() {
  const [token, setToken] = useState<string | null>(null);
  const [bookings, setBookings] = useState<CustomerBookingSummary[]>([]);
  const [searchCode, setSearchCode] = useState("");
  const [guestCode, setGuestCode] = useState("");
  const [guestContact, setGuestContact] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadBookings(activeToken: string | null, code?: string) {
    if (!activeToken) return;
    setLoading(true);
    setError(null);
    try {
      const qs = code?.trim() ? `?code=${encodeURIComponent(code.trim().toUpperCase())}` : "";
      const res = await fetchWithCustomerAuth(`/api/v1/bookings${qs}`);
      const json = await res.json();
      if (!res.ok) {
        if (res.status === 401) {
          setToken(null);
          setBookings([]);
          setError("Sesi masuk Anda telah berakhir. Silakan masuk kembali atau gunakan Cek Cepat Kode Pesanan di bawah.");
          return;
        }
        setError(json.error?.message ?? "Gagal memuat daftar pesanan.");
        return;
      }
      setBookings(json.data);
    } catch {
      setError("Koneksi ke server terputus. Coba lagi.");
    } finally {
      setLoading(false);
    }
  }

  async function handleGuestLookup(e?: React.FormEvent, overrideCode?: string, overrideContact?: string) {
    if (e) e.preventDefault();
    const c = (overrideCode ?? guestCode).trim().toUpperCase();
    const ct = (overrideContact ?? guestContact).trim();
    if (!c || !ct) {
      setError("Masukkan Kode Unik Pesanan beserta Email atau Nomor WhatsApp yang digunakan saat memesan.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ code: c, contact: ct });
      const res = await fetch(`/api/v1/bookings/lookup?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error?.message ?? "Pesanan tidak ditemukan.");
        return;
      }
      const b = json.data;
      try {
        localStorage.setItem("ttm_last_booking", JSON.stringify({ id: b.id, code: b.code, contact: ct }));
      } catch {
        // ignore storage quota
      }
      setBookings([
        {
          id: b.id,
          code: b.code,
          status: b.status,
          status_reason: b.status_reason,
          scheme: b.scheme,
          start_at: b.start_at,
          end_at: b.end_at,
          rental_days: b.rental_days,
          pickup_point: b.pickup_point,
          total_idr: b.total_idr,
          deposit_idr: b.deposit_idr,
          voucher_url: b.voucher_url,
          confirmed_at: b.confirmed_at,
          created_at: b.created_at,
          vehicle: {
            name: b.vehicle.name,
            type: b.vehicle.type,
            plate_no: b.vehicle.plate_no,
            photo: b.vehicle.photo,
            partner_name: b.vehicle.partner_name,
          },
          documents: b.documents ?? [],
        },
      ]);
    } catch {
      setError("Koneksi ke server terputus. Coba lagi.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    try {
      const lastRaw = localStorage.getItem("ttm_last_booking");
      if (lastRaw) {
        const last = JSON.parse(lastRaw) as { code?: string; contact?: string };
        if (last.code) setGuestCode(last.code);
        if (last.contact) setGuestContact(last.contact);
      }
    } catch {
      // ignore invalid storage
    }

    const sync = () => {
      const t = localStorage.getItem("ttm_customer_token");
      setToken(t);
      if (t) {
        void loadBookings(t);
      } else {
        try {
          const lastRaw = localStorage.getItem("ttm_last_booking");
          if (lastRaw) {
            const last = JSON.parse(lastRaw) as { code?: string; contact?: string };
            if (last.code && last.contact) {
              void handleGuestLookup(undefined, last.code, last.contact);
              return;
            }
          }
        } catch {
          // ignore
        }
        setBookings([]);
      }
    };
    sync();
    window.addEventListener("ttm-auth-change", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("ttm-auth-change", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return (
    <div className="container" style={{ padding: "24px 16px 64px" }}>
      <div className="glass-panel" style={{ padding: "20px", marginBottom: "18px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
          <div>
            <h1 style={{ fontSize: "1.45rem", fontWeight: 800 }}>Pesanan Saya &amp; Status ACC</h1>
            <p style={{ fontSize: "0.88rem", color: "var(--ink-secondary)", marginTop: "4px" }}>
              Pantau status verifikasi pembayaran QRIS, ACC admin, kode unik pesanan, serta E-Voucher resmi Anda.
            </p>
          </div>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            {!token && (
              <button
                type="button"
                className="secondary-btn"
                onClick={() => window.dispatchEvent(new Event("ttm-open-auth"))}
              >
                Masuk Akun Pelanggan
              </button>
            )}
            <button
              type="button"
              className="cta-btn"
              disabled={loading}
              onClick={() => {
                if (token) void loadBookings(token, searchCode);
                else if (guestCode && guestContact) void handleGuestLookup();
              }}
            >
              {loading ? "Memuat..." : "Segarkan Status"}
            </button>
          </div>
        </div>

        {token ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadBookings(token, searchCode);
            }}
            style={{ display: "flex", gap: "10px", marginTop: "14px", flexWrap: "wrap" }}
          >
            <input
              className="glass-input"
              style={{ flex: "1 1 240px" }}
              placeholder="Filter kode unik pesanan (contoh: TTM-261125-XXXX)"
              value={searchCode}
              onChange={(e) => setSearchCode(e.target.value)}
            />
            <button type="submit" className="nav-pill" style={{ minHeight: "44px" }}>
              Cari Kode
            </button>
            {searchCode && (
              <button
                type="button"
                className="nav-pill"
                style={{ minHeight: "44px" }}
                onClick={() => {
                  setSearchCode("");
                  void loadBookings(token, "");
                }}
              >
                Tampilkan Semua
              </button>
            )}
          </form>
        ) : (
          <form
            onSubmit={(e) => void handleGuestLookup(e)}
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
              gap: "10px",
              marginTop: "14px",
              alignItems: "end",
            }}
          >
            <div className="field-group">
              <label htmlFor="g-code" className="field-label">Kode Unik Pesanan</label>
              <input
                id="g-code"
                className="glass-input"
                placeholder="Contoh: TTM-261125-X6XZ"
                value={guestCode}
                onChange={(e) => setGuestCode(e.target.value.toUpperCase())}
              />
            </div>
            <div className="field-group">
              <label htmlFor="g-contact" className="field-label">Email atau Nomor WhatsApp Pemesan</label>
              <input
                id="g-contact"
                className="glass-input"
                placeholder="nama@email.com atau 0812..."
                value={guestContact}
                onChange={(e) => setGuestContact(e.target.value)}
              />
            </div>
            <button type="submit" className="cta-btn" disabled={loading}>
              {loading ? "Mencari..." : "Cek Pesanan Sekarang"}
            </button>
          </form>
        )}
      </div>

      {error && (
        <div className="error-box" style={{ marginBottom: "14px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <span>⚠ {error}</span>
          {!token && (
            <button
              type="button"
              className="secondary-btn"
              style={{ minHeight: "34px", fontSize: "0.8rem" }}
              onClick={() => window.dispatchEvent(new Event("ttm-open-auth"))}
            >
              Masuk dengan Email &amp; Sandi
            </button>
          )}
        </div>
      )}

      {bookings.length === 0 && !loading ? (
        <div className="glass-panel-light" style={{ padding: "26px", textAlign: "center", display: "grid", gap: "10px", maxWidth: "560px", margin: "0 auto" }}>
          <p style={{ fontWeight: 800, fontSize: "1.08rem" }}>
            {token ? "Belum ada pesanan pada akun ini." : "Masukkan Kode Unik Pesanan atau Masuk Akun untuk melihat pesanan Anda."}
          </p>
          <p style={{ color: "#475569", fontSize: "0.88rem" }}>
            Jika Anda baru saja memesan, Anda dapat masuk ke akun pelanggan Anda atau memasukkan Kode Unik Pesanan (TTM-...) beserta email/WhatsApp di atas.
          </p>
          <div style={{ display: "flex", justifyContent: "center", gap: "10px", flexWrap: "wrap", marginTop: "6px" }}>
            {!token && (
              <button
                type="button"
                className="cta-btn"
                onClick={() => window.dispatchEvent(new Event("ttm-open-auth"))}
              >
                Masuk Akun Pelanggan
              </button>
            )}
            <Link
              href="/kendaraan"
              className={token ? "cta-btn" : "secondary-btn"}
              style={{ display: "inline-flex", alignItems: "center" }}
            >
              Lihat Katalog Armada
            </Link>
          </div>
        </div>
      ) : (
        <div style={{ display: "grid", gap: "16px" }}>
          {bookings.map((b) => {
            const badge = formatAccBadge(b.status);
            const badgeStyle =
              badge.tone === "ok"
                ? { background: "rgba(20, 184, 166, 0.22)", color: "#0f766e", border: "1px solid rgba(20, 184, 166, 0.55)" }
                : badge.tone === "warn"
                  ? { background: "rgba(245, 158, 11, 0.2)", color: "#92400e", border: "1px solid rgba(245, 158, 11, 0.55)" }
                  : { background: "rgba(220, 38, 38, 0.16)", color: "#991b1b", border: "1px solid rgba(220, 38, 38, 0.45)" };

            const rejectedDoc = b.documents.find((d) => d.status === "REJECTED");

            return (
              <article key={b.id} className="glass-panel-light" style={{ padding: "20px", display: "grid", gap: "12px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px", flexWrap: "wrap" }}>
                  <div>
                    <div style={{ fontSize: "0.76rem", fontWeight: 800, color: "#0e8fa6", letterSpacing: "0.05em" }}>
                      KODE UNIK PESANAN
                    </div>
                    <div style={{ fontSize: "1.28rem", fontWeight: 800, fontFamily: "monospace" }}>
                      {b.code}
                    </div>
                    <div style={{ fontSize: "0.94rem", fontWeight: 700, marginTop: "4px" }}>
                      {b.vehicle.name} &middot; Plat <strong>{b.vehicle.plate_no}</strong> ({b.vehicle.partner_name})
                    </div>
                  </div>
                  <span
                    style={{
                      ...badgeStyle,
                      padding: "6px 14px",
                      borderRadius: "99px",
                      fontSize: "0.82rem",
                      fontWeight: 800,
                    }}
                  >
                    {badge.tone === "ok" ? "✓ " : badge.tone === "warn" ? "⏳ " : "✕ "}
                    {badge.label}
                  </span>
                </div>

                <div
                  className="glass-subcard"
                  style={{
                    padding: "12px 14px",
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
                    gap: "8px",
                    fontSize: "0.86rem",
                  }}
                >
                  <div><strong>Skema:</strong> {b.scheme === "DENGAN_SOPIR" ? "Dengan Sopir" : "Lepas Kunci"} ({b.rental_days} hari)</div>
                  <div><strong>Titik Temu:</strong> {b.pickup_point}</div>
                  <div><strong>Ambil:</strong> {b.start_at}</div>
                  <div><strong>Kembali:</strong> {b.end_at}</div>
                  <div><strong>Total Tagihan:</strong> {idr(b.total_idr + b.deposit_idr)} (Sewa {idr(b.total_idr)} + Dep {idr(b.deposit_idr)})</div>
                </div>

                {b.status === "DOKUMEN_DITOLAK" && rejectedDoc && (
                  <div className="error-box">
                    ⚠ <strong>{formatDocType(rejectedDoc.doc_type)} ditolak admin:</strong>{" "}
                    {formatRejectReason(rejectedDoc.reject_reason_code)}
                    {rejectedDoc.reject_note && rejectedDoc.reject_note !== formatRejectReason(rejectedDoc.reject_reason_code)
                      ? ` — ${rejectedDoc.reject_note}`
                      : ""}
                    . Buka detail pesanan untuk mengunggah ulang.
                  </div>
                )}

                <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                  <Link
                    href={`/pesanan/${b.id}`}
                    className="cta-btn"
                    style={{ display: "inline-flex", alignItems: "center" }}
                  >
                    {b.status === "DOKUMEN_DITOLAK" ? "Perbaiki & Unggah Ulang" : "Lihat Bukti & Detail Pesanan"}
                  </Link>
                  {b.voucher_url && (
                    <Link
                      href={b.voucher_url}
                      className="secondary-btn"
                      style={{ display: "inline-flex", alignItems: "center" }}
                    >
                      Buka E-Voucher Resmi
                    </Link>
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
