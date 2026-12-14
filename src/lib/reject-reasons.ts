export const REJECT_REASONS = [
  { code: "PAYMENT_NOT_RECEIVED", label: "Uang belum masuk / transfer tidak ditemukan" },
  { code: "AMOUNT_MISMATCH", label: "Nominal transfer tidak sesuai total tagihan" },
  { code: "BLUR", label: "Foto dokumen / bukti transfer buram atau tidak terbaca" },
  { code: "EXPIRED_SIM", label: "Masa berlaku SIM sudah habis / kedaluwarsa" },
  { code: "NAME_MISMATCH", label: "Nama / data dokumen tidak sesuai data penyewa" },
  { code: "WRONG_SIM_CLASS", label: "Golongan SIM tidak sesuai jenis kendaraan" },
  { code: "INCOMPLETE", label: "Dokumen terpotong / tidak lengkap" },
  { code: "SUSPECTED_FAKE", label: "Bukti / dokumen terindikasi editan atau tidak asli" },
  { code: "OTHER", label: "Alasan lainnya (wajib isi catatan)" },
] as const;

export type RejectReasonCode = (typeof REJECT_REASONS)[number]["code"];

export const REJECT_REASON_CODES = REJECT_REASONS.map((r) => r.code) as [
  RejectReasonCode,
  ...RejectReasonCode[],
];

export function formatRejectReason(code: string | null | undefined): string {
  if (!code) return "";
  return REJECT_REASONS.find((r) => r.code === code)?.label ?? code;
}

export function formatDocType(docType: string): string {
  if (docType === "BUKTI_TRANSFER") return "Bukti Transfer QRIS";
  if (docType === "KTP") return "KTP";
  if (docType === "SIM") return "SIM";
  return docType;
}

export function formatAccBadge(status: string): {
  label: string;
  tone: "ok" | "warn" | "bad" | "neutral";
} {
  switch (status) {
    case "DIKONFIRMASI":
      return { label: "Sudah Di-ACC (Terkonfirmasi)", tone: "ok" };
    case "BERJALAN":
      return { label: "Sedang Berjalan (Sudah Di-ACC)", tone: "ok" };
    case "SELESAI":
      return { label: "Selesai", tone: "ok" };
    case "MENUNGGU_VERIFIKASI":
      return { label: "Menunggu ACC Admin", tone: "warn" };
    case "MENUNGGU_PEMBAYARAN":
      return { label: "Menunggu Pembayaran", tone: "warn" };
    case "DOKUMEN_DITOLAK":
      return { label: "Ditolak Admin — Perlu Perbaikan", tone: "bad" };
    case "DIBATALKAN":
    case "KEDALUWARSA":
      return { label: status === "DIBATALKAN" ? "Dibatalkan" : "Kedaluwarsa", tone: "bad" };
    default:
      return { label: status, tone: "neutral" };
  }
}
