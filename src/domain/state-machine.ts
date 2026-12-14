// Exact booking state machine from PRD Section 4.4

import { ApiError } from "@/lib/errors";

export type BookingStatus =
  | "DRAFT"
  | "MENUNGGU_VERIFIKASI"
  | "DOKUMEN_DITOLAK"
  | "MENUNGGU_PEMBAYARAN"
  | "KEDALUWARSA"
  | "DIBAYAR"
  | "DIKONFIRMASI"
  | "BERJALAN"
  | "SELESAI"
  | "DIBATALKAN"
  | "DIREFUND";

export const ALLOWED_TRANSITIONS: Record<BookingStatus, readonly BookingStatus[]> = {
  DRAFT: ["MENUNGGU_VERIFIKASI", "KEDALUWARSA", "DIBATALKAN"],
  MENUNGGU_VERIFIKASI: ["MENUNGGU_PEMBAYARAN", "DIKONFIRMASI", "DOKUMEN_DITOLAK", "KEDALUWARSA", "DIBATALKAN"],
  DOKUMEN_DITOLAK: ["MENUNGGU_VERIFIKASI", "DIBATALKAN"],
  MENUNGGU_PEMBAYARAN: ["DIBAYAR", "KEDALUWARSA", "DIBATALKAN"],
  KEDALUWARSA: ["DIBAYAR"], // AC-3.2.b: late payment when vehicle is still free
  DIBAYAR: ["DIKONFIRMASI"],
  DIKONFIRMASI: ["BERJALAN", "DIBATALKAN"],
  BERJALAN: ["BERJALAN", "SELESAI"],
  SELESAI: [],
  DIBATALKAN: ["DIREFUND"],
  DIREFUND: [],
};

export function canTransition(from: BookingStatus, to: BookingStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function assertTransition(from: BookingStatus, to: BookingStatus): void {
  if (!canTransition(from, to)) {
    throw new ApiError({
      status: 409,
      code: "INVALID_STATE",
      message: `Transisi status dari ${from} ke ${to} tidak diizinkan.`,
      details: [{ field: "status", issue: `${from}_TO_${to}` }],
    });
  }
}
