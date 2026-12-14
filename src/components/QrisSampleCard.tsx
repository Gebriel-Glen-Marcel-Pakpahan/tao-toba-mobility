"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import {
  MUG1III_MERCHANT_INFO,
  MUG1III_STATIC_QRIS,
  buildDynamicQrisPayload,
} from "@/lib/qris";

function idr(n: number): string {
  return `Rp${Math.trunc(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

export function QrisSampleCard(props: {
  bookingCode: string;
  payableIdr: number;
  rentalIdr: number;
  depositIdr: number;
}) {
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [useStaticFallback, setUseStaticFallback] = useState(false);
  const [copiedAmount, setCopiedAmount] = useState(false);

  const cleanPayable = Math.max(0, Math.trunc(props.payableIdr));
  const qrisPayload = useStaticFallback
    ? MUG1III_STATIC_QRIS
    : buildDynamicQrisPayload(cleanPayable);

  useEffect(() => {
    QRCode.toDataURL(qrisPayload, {
      width: 280,
      margin: 1,
      errorCorrectionLevel: "M",
      color: {
        dark: "#000000",
        light: "#FFFFFF",
      },
    })
      .then(setQrUrl)
      .catch(() => setQrUrl(null));
  }, [qrisPayload]);

  function handleDownloadQris() {
    if (!qrUrl) return;
    const link = document.createElement("a");
    link.href = qrUrl;
    link.download = `QRIS-MUG1III-STORE-${props.bookingCode}-${cleanPayable}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  function handleCopyAmount() {
    void navigator.clipboard?.writeText(String(cleanPayable));
    setCopiedAmount(true);
    setTimeout(() => setCopiedAmount(false), 2000);
  }

  return (
    <div
      style={{
        position: "relative",
        overflow: "hidden",
        borderRadius: "18px",
        background: "#ffffff",
        color: "#0f172a",
        padding: "18px 16px 16px",
        display: "grid",
        gap: "10px",
        textAlign: "center",
        border: "2px solid #e2e8f0",
        boxShadow: "0 14px 34px rgba(7, 30, 52, 0.14)",
      }}
    >
      {/* Top red accent corner triangles inspired by official QRIS GPN sheet */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          top: "76px",
          left: "-36px",
          width: "72px",
          height: "72px",
          background: "#e11d48",
          transform: "rotate(45deg)",
          opacity: 0.9,
          pointerEvents: "none",
        }}
      />

      {/* QRIS & GPN Header Bar */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "8px",
          borderBottom: "1px solid #f1f5f9",
          paddingBottom: "8px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "6px", textAlign: "left" }}>
          <span
            style={{
              padding: "3px 8px",
              borderRadius: "6px",
              background: "#0f172a",
              color: "#ffffff",
              fontSize: "0.82rem",
              fontWeight: 900,
              letterSpacing: "0.06em",
            }}
          >
            QRIS
          </span>
          <span style={{ fontSize: "0.66rem", fontWeight: 800, lineHeight: 1.15, color: "#1e293b" }}>
            QR Code Standar
            <br />
            Pembayaran Nasional
          </span>
        </div>

        <span
          style={{
            padding: "3px 9px",
            borderRadius: "99px",
            background: "rgba(225, 29, 72, 0.1)",
            color: "#be123c",
            border: "1px solid rgba(225, 29, 72, 0.3)",
            fontSize: "0.7rem",
            fontWeight: 800,
          }}
        >
          GPN &middot; AUTO NOMINAL
        </span>
      </div>

      {/* Merchant Identity: MUG1III STORE */}
      <div style={{ display: "grid", gap: "2px", marginTop: "2px" }}>
        <div style={{ fontWeight: 900, fontSize: "1.18rem", letterSpacing: "0.02em", color: "#0f172a" }}>
          {MUG1III_MERCHANT_INFO.merchantName}
        </div>
        <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "#334155" }}>
          NMID : {MUG1III_MERCHANT_INFO.nmid}
        </div>
        <div style={{ fontSize: "0.78rem", fontWeight: 800, color: "#475569" }}>
          {MUG1III_MERCHANT_INFO.terminalId}
        </div>
      </div>

      {/* Generated Dynamic QR Code */}
      <div style={{ display: "flex", justifyContent: "center", margin: "2px 0" }}>
        {qrUrl ? (
          <img
            src={qrUrl}
            alt={`QRIS ${MUG1III_MERCHANT_INFO.merchantName} - ${props.bookingCode}`}
            width={215}
            height={215}
            style={{
              borderRadius: "12px",
              border: "4px solid #ffffff",
              boxShadow: "0 6px 22px rgba(15, 23, 42, 0.12)",
            }}
          />
        ) : (
          <div style={{ width: 215, height: 215, background: "#f1f5f9", borderRadius: "12px" }} />
        )}
      </div>

      <div style={{ fontSize: "0.73rem", fontWeight: 800, letterSpacing: "0.04em", color: "#334155" }}>
        SATU QRIS UNTUK SEMUA
      </div>

      {/* Dynamic Total Amount Callout */}
      <div
        style={{
          background: "#f0fdfa",
          border: "1.5px solid #5eead4",
          borderRadius: "12px",
          padding: "10px 12px",
          display: "grid",
          gap: "3px",
        }}
      >
        <div style={{ fontSize: "0.72rem", fontWeight: 800, color: "#0f766e", textTransform: "uppercase" }}>
          {useStaticFallback ? "Mode QRIS Statis (Input Nominal Manual)" : "Nominal Otomatis Tertagih Saat Scan"}
        </div>
        <div style={{ fontSize: "1.28rem", fontWeight: 900, color: "#0b2545" }}>
          {idr(cleanPayable)}
        </div>
        <div style={{ fontSize: "0.75rem", color: "#334155" }}>
          Sewa {idr(props.rentalIdr)} + Deposit refundable {idr(props.depositIdr)} &middot; Kode{" "}
          <strong>{props.bookingCode}</strong>
        </div>
      </div>

      {/* Quick Action Buttons for Mobile Banking / E-Wallet Users */}
      <div style={{ display: "flex", justifyContent: "center", gap: "8px", flexWrap: "wrap" }}>
        <button
          type="button"
          className="secondary-btn"
          style={{ minHeight: "34px", padding: "0 12px", fontSize: "0.76rem" }}
          onClick={handleDownloadQris}
          disabled={!qrUrl}
        >
          Unduh Gambar QRIS
        </button>
        <button
          type="button"
          className="secondary-btn"
          style={{ minHeight: "34px", padding: "0 12px", fontSize: "0.76rem" }}
          onClick={handleCopyAmount}
        >
          {copiedAmount ? "✓ Nominal Tersalin" : "Salin Nominal"}
        </button>
        <button
          type="button"
          className="secondary-btn"
          style={{ minHeight: "34px", padding: "0 12px", fontSize: "0.74rem", opacity: 0.88 }}
          onClick={() => setUseStaticFallback((v) => !v)}
        >
          {useStaticFallback ? "Gunakan QRIS Otomatis" : "QRIS Statis (Manual)"}
        </button>
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontSize: "0.68rem",
          color: "#64748b",
          borderTop: "1px solid #f1f5f9",
          paddingTop: "6px",
        }}
      >
        <span>Dicetak oleh: {MUG1III_MERCHANT_INFO.printedBy}</span>
        <span>www.aspi-qris.id</span>
      </div>
    </div>
  );
}
