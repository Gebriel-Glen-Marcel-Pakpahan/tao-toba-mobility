import QRCode from "qrcode";
import Link from "next/link";
import { query } from "@/lib/db";
import { env } from "@/lib/env";
import { signVoucherQr } from "@/lib/crypto";
import { formatIdr, formatWibIso } from "@/lib/http";
import { PrintVoucherButton } from "@/components/PrintVoucherButton";

export const dynamic = "force-dynamic";

export default async function VoucherPage(props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;

  const res = await query<{
    code: string;
    status: string;
    scheme: string;
    start_at: string;
    end_at: string;
    rental_days: number;
    pickup_point: string;
    total_idr: string;
    deposit_idr: string;
    voucher_expires_at: string | null;
    customer_name: string;
    customer_phone: string;
    vehicle_name: string;
    vehicle_plate: string;
    partner_name: string;
  }>(
    `SELECT b.code, b.status, b.scheme, b.start_at::text, b.end_at::text, b.rental_days,
            b.pickup_point, b.total_idr, b.deposit_idr, b.voucher_expires_at::text,
            c.full_name AS customer_name, c.phone AS customer_phone,
            v.name AS vehicle_name, v.plate_no AS vehicle_plate, p.name AS partner_name
       FROM bookings b
       JOIN customers c ON c.id = b.customer_id
       JOIN vehicles v ON v.id = b.vehicle_id
       JOIN partners p ON p.id = v.partner_id
      WHERE b.voucher_token = $1`,
    [token]
  );

  const v = res.rows[0];
  if (!v) {
    return (
      <div className="container" style={{ padding: "32px 16px" }}>
        <div className="glass-panel-light" style={{ padding: "24px", maxWidth: "560px", margin: "0 auto" }}>
          <h1>E-Voucher Tidak Ditemukan</h1>
          <p style={{ marginTop: "8px" }}>Tautan e-voucher tidak valid atau masa berlakunya habis.</p>
        </div>
      </div>
    );
  }

  const qrPayload = signVoucherQr(v.code, token);
  const qrDataUrl = await QRCode.toDataURL(qrPayload, { width: 220, margin: 1 });

  return (
    <div className="container" style={{ padding: "28px 16px 64px" }}>
      <article className="glass-panel-light" style={{ padding: "24px", maxWidth: "600px", margin: "0 auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
          <div>
            <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "#0e8fa6" }}>E-VOUCHER RESMI</div>
            <h1 style={{ fontSize: "1.5rem", fontWeight: 800 }}>{v.code}</h1>
          </div>
          <img src="/images/logo.jpeg" alt="Tao Toba Mobility" width={54} height={54} style={{ borderRadius: "50%" }} />
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", margin: "18px 0" }}>
          <img src={qrDataUrl} alt={`QR E-Voucher ${v.code}`} width={200} height={200} />
          <code style={{ fontSize: "0.72rem", color: "#475569", marginTop: "6px", wordBreak: "break-all" }}>
            {qrPayload}
          </code>
        </div>

        <div style={{ display: "grid", gap: "8px", fontSize: "0.94rem", borderTop: "1px solid #cbd5e1", paddingTop: "14px" }}>
          <div><strong>Penyewa:</strong> {v.customer_name} ({v.customer_phone})</div>
          <div><strong>Status:</strong> {v.status}</div>
          <div><strong>Kendaraan:</strong> {v.vehicle_name} ({v.vehicle_plate}) &middot; Mitra {v.partner_name}</div>
          <div><strong>Skema:</strong> {v.scheme === "DENGAN_SOPIR" ? "Dengan Sopir" : "Lepas Kunci"} ({v.rental_days} hari)</div>
          <div><strong>Waktu Ambil:</strong> {formatWibIso(v.start_at)}</div>
          <div><strong>Waktu Kembali:</strong> {formatWibIso(v.end_at)}</div>
          <div><strong>Titik Temu:</strong> {v.pickup_point}</div>
          <div><strong>Total Sewa:</strong> {formatIdr(Number(v.total_idr))} &middot; <strong>Deposit:</strong> {formatIdr(Number(v.deposit_idr))}</div>
          <div style={{ marginTop: "6px", color: "#8b1e24", fontWeight: 700 }}>
            Nomor Darurat Lapangan 24 Jam: +{env.emergencyNumber()}
          </div>
        </div>

        <div className="no-print" style={{ display: "flex", gap: "10px", marginTop: "20px", flexWrap: "wrap" }}>
          <PrintVoucherButton />
          <Link href="/panduan-rute" className="secondary-btn" style={{ display: "inline-flex", alignItems: "center" }}>
            Panduan Rute Wisata Toba
          </Link>
        </div>
      </article>
    </div>
  );
}
