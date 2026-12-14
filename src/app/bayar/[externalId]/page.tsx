"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { QrisSampleCard } from "@/components/QrisSampleCard";

interface InvoiceInfo {
  id: string;
  booking_id: string;
  booking_code: string;
  external_id: string;
  vehicle_name: string;
  rental_idr: number;
  deposit_idr: number;
  amount_idr: number;
  status: string;
  expires_at: string;
  voucher_url: string | null;
}

function idr(n: number): string {
  return `Rp${Math.trunc(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

export default function BayarPage() {
  const params = useParams<{ externalId: string }>();
  const router = useRouter();
  const [invoice, setInvoice] = useState<InvoiceInfo | null>(null);
  const [method, setMethod] = useState<"QRIS" | "VA_BRI" | "VA_BCA" | "GOPAY" | "OVO">("QRIS");
  const [countdown, setCountdown] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/v1/dev/pay/${encodeURIComponent(params.externalId)}`)
      .then((r) => r.json())
      .then((j) => {
        if (j.error) setError(j.error.message);
        else setInvoice(j.data);
      })
      .catch(() => setError("Gagal memuat tagihan."));
  }, [params.externalId]);

  useEffect(() => {
    if (!invoice) return;
    const timer = setInterval(() => {
      const diff = Date.parse(invoice.expires_at) - Date.now();
      if (diff <= 0) {
        setCountdown("00:00 (Kedaluwarsa)");
        clearInterval(timer);
        return;
      }
      const m = Math.floor(diff / 60_000);
      const s = Math.floor((diff % 60_000) / 1000);
      setCountdown(`${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`);
    }, 1000);
    return () => clearInterval(timer);
  }, [invoice]);

  async function simulate(action: "PAID" | "EXPIRED" | "FAILED") {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/dev/pay/${encodeURIComponent(params.externalId)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, method }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error?.message ?? "Simulasi gagal.");
        return;
      }
      if (json.data.voucher_url) {
        router.push(json.data.voucher_url);
      } else if (invoice) {
        router.push(`/pesanan/${invoice.booking_id}`);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container" style={{ padding: "28px 16px 64px" }}>
      <div className="glass-panel-light" style={{ padding: "24px", maxWidth: "560px", margin: "0 auto" }}>
        <h1 style={{ fontSize: "1.35rem", fontWeight: 800 }}>Pembayaran Tagihan</h1>
        <p style={{ fontSize: "0.85rem", color: "#475569", marginTop: "4px" }}>
          Mode Sandbox Payment Gateway (FakeGateway) &middot; Tanpa penyimpanan kartu
        </p>

        {error && <div className="error-box" style={{ marginTop: "14px" }}>{error}</div>}

        {invoice && (
          <div style={{ display: "grid", gap: "14px", marginTop: "16px" }}>
            <div className="info-box">
              <div>Kode Pesanan: <strong>{invoice.booking_code}</strong> ({invoice.vehicle_name})</div>
              <div>Batas Waktu Bayar: <strong>{countdown || "60:00"}</strong></div>
              <div style={{ marginTop: "8px", borderTop: "1px solid #99f6e4", paddingTop: "8px" }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Biaya Sewa</span>
                  <strong>{idr(invoice.rental_idr)}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Deposit Refundable (BR-17)</span>
                  <strong>{idr(invoice.deposit_idr)}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "1.1rem", marginTop: "6px" }}>
                  <span>Total Tagihan</span>
                  <strong>{idr(invoice.amount_idr)}</strong>
                </div>
              </div>
            </div>

            {invoice.status === "PAID" && invoice.voucher_url ? (
              <Link href={invoice.voucher_url} className="cta-btn" style={{ textAlign: "center", lineHeight: "44px" }}>
                Tagihan Lunas — Buka E-Voucher
              </Link>
            ) : (
              <>
                <div className="field-group">
                  <label htmlFor="pay-method" className="field-label-dark">Metode Pembayaran</label>
                  <select
                    id="pay-method"
                    className="solid-input"
                    value={method}
                    onChange={(e) => setMethod(e.target.value as typeof method)}
                  >
                    <option value="QRIS">QRIS MUG1III STORE (Semua Bank &amp; E-Wallet)</option>
                    <option value="VA_BRI">Virtual Account BRI</option>
                    <option value="VA_BCA">Virtual Account BCA</option>
                    <option value="GOPAY">GoPay</option>
                    <option value="OVO">OVO</option>
                  </select>
                </div>

                {method === "QRIS" && (
                  <QrisSampleCard
                    bookingCode={invoice.booking_code}
                    payableIdr={invoice.amount_idr}
                    rentalIdr={invoice.rental_idr}
                    depositIdr={invoice.deposit_idr}
                  />
                )}

                <button type="button" className="cta-btn" disabled={busy} onClick={() => simulate("PAID")}>
                  {busy ? "Memproses webhook..." : `Simulasikan Pembayaran Berhasil (${method})`}
                </button>
                <div style={{ display: "flex", gap: "10px" }}>
                  <button type="button" className="secondary-btn" style={{ flex: 1 }} disabled={busy} onClick={() => simulate("EXPIRED")}>
                    Simulasi Kedaluwarsa
                  </button>
                  <button type="button" className="danger-btn" style={{ flex: 1 }} disabled={busy} onClick={() => simulate("FAILED")}>
                    Simulasi Gagal
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
