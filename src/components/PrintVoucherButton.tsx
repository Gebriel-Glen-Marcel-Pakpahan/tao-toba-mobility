"use client";

export function PrintVoucherButton() {
  return (
    <button type="button" className="cta-btn" onClick={() => window.print()}>
      Cetak / Simpan PDF
    </button>
  );
}
