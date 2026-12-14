"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { compressImageFile } from "@/lib/client-compress";
import { DbStorageDiagram, type DbStatsData } from "@/components/DbStorageDiagram";
import {
  REJECT_REASONS,
  formatAccBadge,
  formatDocType,
  formatRejectReason,
  type RejectReasonCode,
} from "@/lib/reject-reasons";
import {
  diffDaysYmd,
  formatMonthLabelId,
  formatShortDateId,
  shiftMonth,
} from "@/lib/schedule-utils";
import { calculateReturnPenalty } from "@/domain/pricing";

interface StaffInfo {
  id: string;
  email: string;
  full_name: string;
  role: "SUPER_ADMIN" | "ADMIN_OPS" | "FIELD_STAFF" | "FINANCE";
}

interface AdminBooking {
  id: string;
  code: string;
  status: string;
  scheme: string;
  start_at: string;
  end_at: string;
  rental_days: number;
  pickup_point: string;
  total_idr: number;
  deposit_idr: number;
  customer_name: string;
  customer_phone: string;
  vehicle_name: string;
  vehicle_plate: string;
  documents: Array<{
    id: string;
    doc_type: string;
    attempt_no: number;
    nik_masked: string | null;
    sim_class: string | null;
    sim_expiry: string | null;
    status: string;
    reject_reason_code?: string | null;
    reject_note?: string | null;
  }>;
}

interface WaTask {
  id: string;
  template: string;
  payload: { recipient?: string; message_text?: string; wa_url?: string };
  created_at: string;
}

interface CaseItem {
  id: string;
  booking_id?: string;
  booking_code: string;
  customer_name?: string;
  customer_phone?: string;
  vehicle_name?: string;
  vehicle_plate?: string;
  deposit_idr?: number;
  kind: string;
  severity: string;
  status: string;
  amount_idr: number | null;
  note: string | null;
  opened_at?: string;
}

function formatCaseKind(kind: string): { label: string; desc: string } {
  switch (kind) {
    case "DAMAGE":
      return { label: "Kerusakan Fisik / Komponen", desc: "Kerusakan bodi, mesin, atau komponen saat pengembalian" };
    case "LATE_RETURN":
      return { label: "Keterlambatan Pengembalian", desc: "Unit dikembalikan melewati batas toleransi 60 menit" };
    case "LOSS":
      return { label: "Kehilangan Perlengkapan", desc: "Helm SNI, jas hujan, kunci, atau STNK hilang" };
    case "ACCIDENT":
      return { label: "Kecelakaan Lalu Lintas", desc: "Insiden kecelakaan selama masa sewa berlangsung" };
    case "LATE_PAYMENT":
      return { label: "Pembayaran Terlambat", desc: "Pembayaran masuk setelah batas waktu tagihan berakhir" };
    case "PAYMENT_MISMATCH":
      return { label: "Selisih Nominal Transfer", desc: "Nominal transfer tidak sesuai dengan total tagihan" };
    case "COMPLAINT":
      return { label: "Keluhan / Kendala Lapangan", desc: "Laporan kendala teknis atau layanan dari penyewa" };
    default:
      return { label: "Kasus Lainnya", desc: "Catatan insiden operasional khusus" };
  }
}

function formatCaseSeverity(sev: string): { label: string; bg: string; color: string } {
  if (sev === "HIGH") return { label: "Prioritas Tinggi (Kritis)", bg: "rgba(220, 38, 38, 0.14)", color: "#b91c1c" };
  if (sev === "MEDIUM") return { label: "Prioritas Sedang", bg: "rgba(245, 158, 11, 0.18)", color: "#92400e" };
  return { label: "Prioritas Rendah", bg: "rgba(14, 165, 233, 0.16)", color: "#0369a1" };
}

function formatCaseStatus(st: string): { label: string; bg: string; color: string } {
  if (st === "OPEN") return { label: "Baru / Belum Ditangani", bg: "#fee2e2", color: "#991b1b" };
  if (st === "IN_PROGRESS") return { label: "Sedang Ditangani", bg: "#fef3c7", color: "#92400e" };
  if (st === "RESOLVED") return { label: "Selesai Ditangani", bg: "#d1fae5", color: "#065f46" };
  return { label: "Ditutup (Arsip)", bg: "#e2e8f0", color: "#334155" };
}

interface AdminScheduleVehicle {
  id: string;
  type: "MOTOR" | "MPV";
  name: string;
  plate_no?: string;
  partner_name: string;
  blocks: Array<{
    id: string;
    kind: "HOLD" | "CONFIRMED" | "MAINTENANCE";
    start_date: string;
    end_date: string;
    booking_code?: string | null;
    booking_status?: string | null;
    customer_name?: string | null;
  }>;
}

function idr(n: number): string {
  return `Rp${Math.trunc(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

function formatDateCompact(isoOrYmd: string): string {
  const ymd = isoOrYmd.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return formatShortDateId(ymd);
  return isoOrYmd;
}

function formatDocStatusLabel(status: string): { label: string; color: string; bg: string } {
  if (status === "APPROVED") return { label: "Disetujui (ACC)", color: "#0f766e", bg: "rgba(20, 184, 166, 0.16)" };
  if (status === "REJECTED") return { label: "Ditolak", color: "#b91c1c", bg: "rgba(220, 38, 38, 0.14)" };
  return { label: "Menunggu Cek", color: "#92400e", bg: "rgba(245, 158, 11, 0.18)" };
}

function formatWaTemplate(template: string): { label: string; tone: "ok" | "warn" | "bad" } {
  switch (template) {
    case "booking_confirmed":
      return { label: "Konfirmasi & E-Voucher", tone: "ok" };
    case "payment_link":
      return { label: "Tautan Pembayaran", tone: "warn" };
    case "document_rejected":
      return { label: "Dokumen Ditolak", tone: "bad" };
    case "refund_processed":
      return { label: "Refund Diproses", tone: "ok" };
    case "return_requested":
      return { label: "Siap Kembalikan Unit", tone: "warn" };
    case "return_completed":
      return { label: "Pengembalian Selesai", tone: "ok" };
    default:
      return { label: template.replace(/_/g, " "), tone: "warn" };
  }
}

function normalizeOriginText(text: string | undefined): string {
  if (!text) return "";
  if (typeof window === "undefined") return text;
  const origin = window.location.origin;
  if (origin.includes("localhost")) return text;
  return text.replace(/https?:\/\/localhost:3000/gi, origin);
}

function normalizeWaHref(rawUrl: string | undefined, recipient: string | undefined, messageText: string): string | undefined {
  if (typeof window === "undefined") return rawUrl;
  const origin = window.location.origin;
  if (!rawUrl) return undefined;
  if (!origin.includes("localhost") && rawUrl.includes("localhost")) {
    const cleanPhone = (recipient ?? "").replace(/[^\d]/g, "");
    if (cleanPhone) {
      return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(messageText)}`;
    }
  }
  return rawUrl;
}

const CHECKLIST_KEYS = [
  {
    key: "engine",
    label: "1. Mesin & Transmisi",
    desc: "Starter hidup lancar, suara mesin halus, tarikan & transmisi normal",
    placeholder: "Contoh: Starter berat / suara mesin kasar...",
  },
  {
    key: "brake",
    label: "2. Sistem Pengereman",
    desc: "Rem depan & belakang pakem, kampas aman, rem tangan (MPV) berfungsi",
    placeholder: "Contoh: Rem belakang kurang pakem / bunyi...",
  },
  {
    key: "tire",
    label: "3. Kondisi Ban & Velg",
    desc: "Tekanan angin cukup, alur ban tebal, tidak bocor atau benjol",
    placeholder: "Contoh: Ban belakang kempes / ada paku...",
  },
  {
    key: "light",
    label: "4. Lampu, Klakson & Kelistrikan",
    desc: "Lampu utama, lampu sein, lampu rem, klakson, dan indikator dashboard hidup",
    placeholder: "Contoh: Lampu sein kiri mati...",
  },
  {
    key: "documents",
    label: "5. STNK & Surat Kendaraan",
    desc: "STNK tersedia di kendaraan dan masa pajak aktif",
    placeholder: "Contoh: Plastik STNK basah / hilang...",
  },
  {
    key: "equipment",
    label: "6. Perlengkapan (Helm / Jas Hujan / AC / P3K)",
    desc: "Motor: 2 Helm SNI & Jas Hujan · Mobil MPV: AC dingin, Dongkrak & Kotak P3K",
    placeholder: "Contoh: Kaca helm lecet / jas hujan sobek / pilih Tidak Berlaku...",
  },
  {
    key: "cleanliness",
    label: "7. Kebersihan & Bodi Eksterior",
    desc: "Bodi bersih, tidak ada baret/penyok baru, jok & kabin rapi",
    placeholder: "Contoh: Baret panjang di bodi kanan depan...",
  },
] as const;

export default function AdminPage() {
  const [token, setToken] = useState<string | null>(null);
  const [staff, setStaff] = useState<StaffInfo | null>(null);
  const [tab, setTab] = useState<"bookings" | "schedule" | "wa" | "handover" | "cases" | "finance" | "security">("bookings");
  const [bookingFilter, setBookingFilter] = useState<"PENDING_ACC" | "ACTIVE" | "ARCHIVE" | "ALL">("ALL");
  const [filterInitialized, setFilterInitialized] = useState(false);
  const [bookings, setBookings] = useState<AdminBooking[]>([]);
  const [waTasks, setWaTasks] = useState<WaTask[]>([]);
  const [cases, setCases] = useState<CaseItem[]>([]);
  const [schedMonth, setSchedMonth] = useState(new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 7));
  const [scheduleVehicles, setScheduleVehicles] = useState<AdminScheduleVehicle[]>([]);
  const [blockVehicleId, setBlockVehicleId] = useState("");
  const [blockStart, setBlockStart] = useState("");
  const [blockEnd, setBlockEnd] = useState("");
  const [dbStats, setDbStats] = useState<DbStatsData | null>(null);
  const [pruning, setPruning] = useState(false);
  const [docPreviewUrl, setDocPreviewUrl] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<{
    bookingId: string;
    docId: string;
    docType: string;
  } | null>(null);
  const [rejectReason, setRejectReason] = useState<RejectReasonCode>("PAYMENT_NOT_RECEIVED");
  const [rejectNote, setRejectNote] = useState("");
  const [returnTargetId, setReturnTargetId] = useState<string | null>(null);
  const [retOdo, setRetOdo] = useState("15400");
  const [retFuel, setRetFuel] = useState("6");
  const [retDamage, setRetDamage] = useState(false);
  const [retMakeAvailableNow, setRetMakeAvailableNow] = useState(true);
  const [retDamageNote, setRetDamageNote] = useState("");
  const [retBusy, setRetBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [hBookingId, setHBookingId] = useState("");
  const [hKind, setHKind] = useState<"PICKUP" | "RETURN">("PICKUP");
  const [hOdo, setHOdo] = useState("15200");
  const [hFuel, setHFuel] = useState("6");
  const [hDamage, setHDamage] = useState(false);
  const [hDamageNote, setHDamageNote] = useState("");
  const [hPhotos, setHPhotos] = useState<FileList | null>(null);
  const [checklist, setChecklist] = useState<Record<string, "OK" | "NOT_OK" | "NA">>({
    engine: "OK",
    brake: "OK",
    tire: "OK",
    light: "OK",
    documents: "OK",
    equipment: "OK",
    cleanliness: "OK",
  });
  const [checklistNotes, setChecklistNotes] = useState<Record<string, string>>({});
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [drawing, setDrawing] = useState(false);

  // Manual case creation & resolution state
  const [showNewCaseForm, setShowNewCaseForm] = useState(false);
  const [newCaseBookingId, setNewCaseBookingId] = useState("");
  const [newCaseKind, setNewCaseKind] = useState<
    "DAMAGE" | "LATE_RETURN" | "LOSS" | "ACCIDENT" | "COMPLAINT" | "OTHER"
  >("DAMAGE");
  const [newCaseSeverity, setNewCaseSeverity] = useState<"LOW" | "MEDIUM" | "HIGH">("HIGH");
  const [newCaseAmount, setNewCaseAmount] = useState("");
  const [newCaseNote, setNewCaseNote] = useState("");
  const [caseBusy, setCaseBusy] = useState(false);

  const [resolveCaseId, setResolveCaseId] = useState<string | null>(null);
  const [resolveDeductIdr, setResolveDeductIdr] = useState("");
  const [resolveStatus, setResolveStatus] = useState<"IN_PROGRESS" | "RESOLVED" | "CLOSED">("RESOLVED");
  const [resolveNote, setResolveNote] = useState("");

  const [periodMonth, setPeriodMonth] = useState(new Date().toISOString().slice(0, 7));

  const [totpSetup, setTotpSetup] = useState<{
    qr_data_url: string;
    manual_key: string;
    setup_token: string;
  } | null>(null);
  const [totpConfirmCode, setTotpConfirmCode] = useState("");
  const [curPassword, setCurPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [secBusy, setSecBusy] = useState(false);

  async function api(path: string, init?: RequestInit) {
    const res = await fetch(path, {
      ...init,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init?.headers ?? {}),
      },
    });
    const text = await res.text();
    const json = text ? JSON.parse(text) : {};
    if (!res.ok) throw new Error(json.error?.message ?? `HTTP ${res.status}`);
    return json.data;
  }

  async function refreshAll(activeToken = token) {
    if (!activeToken) return;
    try {
      const [bRes, waRes, cRes, sRes, dbRes] = await Promise.all([
        fetch("/api/v1/admin/bookings?limit=50", { headers: { Authorization: `Bearer ${activeToken}` } }),
        fetch("/api/v1/admin/tasks?channel=WHATSAPP", { headers: { Authorization: `Bearer ${activeToken}` } }),
        fetch("/api/v1/admin/cases", { headers: { Authorization: `Bearer ${activeToken}` } }),
        fetch(`/api/v1/schedule?month=${encodeURIComponent(schedMonth)}&scope=admin`, {
          headers: { Authorization: `Bearer ${activeToken}` },
        }),
        fetch("/api/v1/admin/db-stats", { headers: { Authorization: `Bearer ${activeToken}` } }),
      ]);

      if (bRes.ok) {
        const list = (await bRes.json()).data as AdminBooking[];
        setBookings(list);
        if (!filterInitialized) {
          const hasPending = list.some((b) => b.status === "MENUNGGU_VERIFIKASI");
          const hasActive = list.some((b) => b.status === "DIKONFIRMASI" || b.status === "BERJALAN");
          setBookingFilter(hasPending ? "PENDING_ACC" : hasActive ? "ACTIVE" : "ALL");
          setFilterInitialized(true);
        }
      }
      if (waRes.ok) setWaTasks((await waRes.json()).data);
      if (cRes.ok) setCases((await cRes.json()).data);
      if (sRes.ok) setScheduleVehicles((await sRes.json()).data.vehicles ?? []);
      if (dbRes.ok) setDbStats((await dbRes.json()).data);
    } catch {
      // ignore partial role 403s
    }
  }

  useEffect(() => {
    const syncAuth = () => {
      const t = localStorage.getItem("ttm_staff_token");
      const s = localStorage.getItem("ttm_staff_info");
      if (t && s) {
        setToken(t);
        setStaff(JSON.parse(s));
        void refreshAll(t);
      } else {
        setToken(null);
        setStaff(null);
      }
    };
    syncAuth();
    window.addEventListener("ttm-auth-change", syncAuth);
    window.addEventListener("storage", syncAuth);
    return () => {
      window.removeEventListener("ttm-auth-change", syncAuth);
      window.removeEventListener("storage", syncAuth);
    };
  }, []);

  useEffect(() => {
    if (token) void refreshAll(token);
  }, [token, schedMonth]);

  async function createMaintenanceBlock(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMsg(null);
    if (!blockVehicleId || !blockStart || !blockEnd || blockEnd <= blockStart) {
      setError("Pilih kendaraan serta tanggal mulai dan tanggal selesai yang valid.");
      return;
    }
    try {
      await api(`/api/v1/admin/vehicles/${blockVehicleId}/blocks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ start_date: blockStart, end_date: blockEnd }),
      });
      setMsg(`Blok jadwal perawatan tersimpan (${formatShortDateId(blockStart)} s.d. ${formatShortDateId(blockEnd)}).`);
      setBlockStart("");
      setBlockEnd("");
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menambah blok jadwal.");
    }
  }

  async function releaseVehicleBlocks(vehicleId: string, blockId?: string, vehicleName?: string) {
    setError(null);
    setMsg(null);
    try {
      const qs = blockId ? `?block_id=${encodeURIComponent(blockId)}` : "";
      await api(`/api/v1/admin/vehicles/${vehicleId}/blocks${qs}`, {
        method: "DELETE",
      });
      setMsg(
        blockId
          ? `Blok jadwal pada ${vehicleName ?? "kendaraan"} berhasil dilepas. Unit kini Tersedia Kembali.`
          : `Seluruh blok jadwal pada ${vehicleName ?? "kendaraan"} telah dilepas. Unit kini berstatus Tersedia Kembali di katalog!`
      );
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal melepas blok jadwal kendaraan.");
    }
  }

  async function pruneDatabase() {
    setError(null);
    setMsg(null);
    setPruning(true);
    try {
      const data = await api("/api/v1/admin/db-stats", { method: "POST" });
      setMsg(
        `Pembersihan & VACUUM selesai: ${data.pruned_idempotency_keys} idempotency, ${data.pruned_notifications} notifikasi lama, ${data.pruned_webhooks} webhook dibersihkan (${data.vacuumed_tables} tabel dioptimalkan).`
      );
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membersihkan cache database.");
    } finally {
      setPruning(false);
    }
  }

  async function decideDoc(
    bookingId: string,
    docId: string,
    decision: "APPROVE" | "REJECT",
    opts?: { reason_code: RejectReasonCode; note?: string }
  ) {
    setError(null);
    setMsg(null);
    if (decision === "REJECT" && opts?.reason_code === "OTHER" && (!opts.note || opts.note.trim().length < 5)) {
      setError("Alasan 'Lainnya' wajib diisi catatan minimal 5 karakter.");
      return;
    }
    try {
      const payload =
        decision === "APPROVE"
          ? { decision: "APPROVE" }
          : {
              decision: "REJECT",
              reason_code: opts?.reason_code ?? "BLUR",
              note: opts?.note?.trim() || formatRejectReason(opts?.reason_code ?? "BLUR"),
            };
      const data = await api(`/api/v1/admin/bookings/${bookingId}/documents/${docId}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      setRejectTarget(null);
      setRejectNote("");
      if (data.booking_status === "DIKONFIRMASI") {
        setMsg("Pesanan di-ACC & DIKONFIRMASI. E-Voucher resmi telah diterbitkan untuk pelanggan.");
      } else if (data.payment_url) {
        setMsg(`Dokumen disetujui. Tautan bayar: ${data.payment_url}`);
      } else if (decision === "REJECT") {
        setMsg(`Dokumen ditolak (${formatRejectReason(opts?.reason_code)}). Status pesanan: ${data.booking_status}.`);
      } else {
        setMsg(`Dokumen disetujui. Menunggu persetujuan dokumen lainnya pada pesanan ini.`);
      }
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memutus dokumen.");
    }
  }

  async function startRental(bookingId: string) {
    setError(null);
    setMsg(null);
    setRetBusy(true);
    try {
      const data = await api(`/api/v1/admin/bookings/${bookingId}/return`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start_rental" }),
      });
      setMsg(data.message ?? "Unit diserahkan, masa sewa aktif.");
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memulai masa sewa.");
    } finally {
      setRetBusy(false);
    }
  }

  async function completeQuickReturn(bookingId: string) {
    setError(null);
    setMsg(null);
    setRetBusy(true);
    try {
      const data = await api(`/api/v1/admin/bookings/${bookingId}/return`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "complete_return",
          odometer_km: Number(retOdo) || 0,
          fuel_level: Math.min(8, Math.max(0, Number(retFuel) || 0)),
          has_damage: retDamage,
          make_available_now: retMakeAvailableNow && !retDamage,
          damage_note: retDamage ? retDamageNote.trim() || "Kerusakan tercatat saat pengembalian" : undefined,
        }),
      });
      setReturnTargetId(null);
      setRetDamage(false);
      setRetMakeAvailableNow(true);
      setRetDamageNote("");
      setMsg(
        retMakeAvailableNow && !retDamage
          ? "Pengembalian selesai dicatat & blok jadwal dilepas. Kendaraan kini berstatus TERSEDIA KEMBALI di katalog!"
          : (data.message ?? "Pengembalian kendaraan selesai dicatat.")
      );
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memproses pengembalian kendaraan.");
    } finally {
      setRetBusy(false);
    }
  }

  async function viewDoc(docId: string) {
    setError(null);
    try {
      const data = await api(`/api/v1/admin/documents/${docId}/url`);
      setDocPreviewUrl(data.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Akses dokumen ditolak.");
    }
  }

  async function markTaskDone(id: string) {
    await api("/api/v1/admin/tasks", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    await refreshAll();
  }

  async function submitHandover(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMsg(null);
    if (!hBookingId) {
      setError("Pilih pesanan terlebih dahulu.");
      return;
    }

    for (const item of CHECKLIST_KEYS) {
      if (checklist[item.key] === "NOT_OK") {
        const noteVal = (checklistNotes[item.key] ?? "").trim();
        if (noteVal.length < 5) {
          setError(`Komponen "${item.label}" ditandai Bermasalah. Wajib isi detail masalah minimal 5 karakter.`);
          return;
        }
      }
    }

    if (!hPhotos || hPhotos.length < 1) {
      setError("Wajib lampirkan minimal 1 foto kondisi kendaraan (disarankan 6 sudut: depan, belakang, kiri, kanan, odometer, bebas).");
      return;
    }

    const angles = ["FRONT", "REAR", "LEFT", "RIGHT", "DASHBOARD", "OTHER"] as const;
    const photoMeta = Array.from(hPhotos).map((_, i) => ({
      angle: angles[i] ?? "OTHER",
    }));

    const checklistPayload: Record<string, string> = { ...checklist };
    const failedNotes: string[] = [];
    for (const item of CHECKLIST_KEYS) {
      const noteVal = (checklistNotes[item.key] ?? "").trim();
      if (noteVal) {
        checklistPayload[`note_${item.key}`] = noteVal;
      }
      if (checklist[item.key] === "NOT_OK") {
        failedNotes.push(`${item.label}: ${noteVal}`);
      }
    }

    const effectiveDamage = hDamage || failedNotes.length > 0;
    const combinedDamageNote =
      [hDamageNote.trim(), failedNotes.join("; ")].filter(Boolean).join(" | ") || undefined;

    const fd = new FormData();
    fd.append(
      "payload",
      JSON.stringify({
        kind: hKind,
        performed_at: new Date().toISOString(),
        odometer_km: Number(hOdo),
        fuel_level: Number(hFuel),
        checklist: checklistPayload,
        photos: photoMeta,
        customer_ack: true,
        offline_captured: !navigator.onLine,
        has_damage: effectiveDamage,
        damage_note: combinedDamageNote,
      })
    );
    const compressedPhotos = await Promise.all(
      Array.from(hPhotos).map(async (f) => (await compressImageFile(f)).file)
    );
    compressedPhotos.forEach((f) => fd.append("photos", f));

    const canvas = canvasRef.current;
    if (canvas) {
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
      if (blob) fd.append("signature", blob, "signature.png");
    }

    try {
      const data = await api(`/api/v1/admin/bookings/${hBookingId}/handover`, {
        method: "POST",
        body: fd,
      });
      setMsg(
        effectiveDamage && hKind === "RETURN"
          ? `Pengembalian disimpan (${data.booking_status}). Karena ada komponen bermasalah/rusak, Tiket Kasus Kerusakan otomatis dibuka di tab Kasus & deposit ditahan.`
          : `Serah terima ${hKind === "PICKUP" ? "Penyerahan Awal" : "Pengembalian"} berhasil disimpan. Status pesanan: ${data.booking_status}.`
      );
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan serah terima.");
    }
  }

  async function handleCreateManualCase(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMsg(null);
    if (!newCaseBookingId) {
      setError("Pilih pesanan yang mengalami kendala/kasus terlebih dahulu.");
      return;
    }
    if (!newCaseNote || newCaseNote.trim().length < 5) {
      setError("Tuliskan kronologi atau rincian kasus minimal 5 karakter.");
      return;
    }
    setCaseBusy(true);
    try {
      await api("/api/v1/admin/cases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          booking_id: newCaseBookingId,
          kind: newCaseKind,
          severity: newCaseSeverity,
          amount_idr: newCaseAmount ? Math.max(0, Number(newCaseAmount)) : undefined,
          note: newCaseNote.trim(),
        }),
      });
      setShowNewCaseForm(false);
      setNewCaseAmount("");
      setNewCaseNote("");
      setMsg("Laporan kasus baru berhasil dibuat dan tercatat di daftar Kasus Terbuka.");
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membuat laporan kasus.");
    } finally {
      setCaseBusy(false);
    }
  }

  async function handleResolveCase(caseId: string) {
    setError(null);
    setMsg(null);
    setCaseBusy(true);
    try {
      const deductVal =
        resolveDeductIdr.trim() !== "" ? Math.max(0, Math.trunc(Number(resolveDeductIdr))) : undefined;
      await api(`/api/v1/admin/cases/${caseId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: resolveStatus,
          ...(typeof deductVal === "number" && !Number.isNaN(deductVal)
            ? { deduct_deposit_idr: deductVal }
            : {}),
          ...(resolveNote.trim() ? { note: resolveNote.trim() } : {}),
        }),
      });
      setResolveCaseId(null);
      setResolveDeductIdr("");
      setResolveNote("");
      setMsg("Status kasus dan keputusan deposit berhasil diperbarui.");
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memperbarui kasus.");
    } finally {
      setCaseBusy(false);
    }
  }

  async function runReconcile() {
    setError(null);
    setMsg(null);
    try {
      const data = await api(`/api/v1/admin/payout-periods/${periodMonth}/reconcile`, {
        method: "POST",
      });
      setMsg(
        `Rekonsiliasi ${periodMonth}: ${data.bookings_processed} pesanan selesai, ${data.payout_items_generated} item payout.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rekonsiliasi gagal.");
    }
  }

  async function closePeriod() {
    setError(null);
    setMsg(null);
    try {
      await api(`/api/v1/admin/payout-periods/${periodMonth}/close`, { method: "POST" });
      setMsg(`Periode ${periodMonth} ditutup dan dikunci.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menutup periode.");
    }
  }

  async function exportCsv() {
    if (!token) return;
    const res = await fetch(`/api/v1/admin/payout-periods/${periodMonth}/export?format=csv`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      setError("Gagal mengunduh CSV.");
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `rekonsiliasi-${periodMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function startTotpRotation() {
    setError(null);
    setMsg(null);
    setSecBusy(true);
    try {
      const data = await api("/api/v1/admin/auth/totp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "init" }),
      });
      setTotpSetup({
        qr_data_url: data.qr_data_url,
        manual_key: data.manual_key,
        setup_token: data.setup_token,
      });
      setTotpConfirmCode("");
      setMsg("Pindai QR dengan Google Authenticator / Authy lalu masukkan 6 digit angka untuk mengaktifkan.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membuat QR TOTP.");
    } finally {
      setSecBusy(false);
    }
  }

  async function confirmTotpRotation() {
    if (!totpSetup) return;
    setError(null);
    setMsg(null);
    setSecBusy(true);
    try {
      const data = await api("/api/v1/admin/auth/totp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "confirm",
          setup_token: totpSetup.setup_token,
          totp_code: totpConfirmCode.trim(),
        }),
      });
      setTotpSetup(null);
      setTotpConfirmCode("");
      setMsg(data.message ?? "Authenticator TOTP baru aktif.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memverifikasi kode TOTP.");
    } finally {
      setSecBusy(false);
    }
  }

  async function submitPasswordChange() {
    setError(null);
    setMsg(null);
    setSecBusy(true);
    try {
      const data = await api("/api/v1/admin/auth/totp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "change_password",
          current_password: curPassword,
          new_password: newPassword,
        }),
      });
      setCurPassword("");
      setNewPassword("");
      setMsg(data.message ?? "Kata sandi berhasil diperbarui.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengubah kata sandi.");
    } finally {
      setSecBusy(false);
    }
  }

  function clearCanvas() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
  }

  if (!token || !staff) {
    return (
      <div className="container" style={{ padding: "48px 16px" }}>
        <div
          className="glass-panel-light"
          style={{
            padding: "28px",
            maxWidth: "460px",
            margin: "0 auto",
            display: "grid",
            gap: "14px",
            textAlign: "center",
          }}
        >
          <h1 style={{ fontSize: "1.3rem", fontWeight: 800 }}>Akses Khusus Staf Terdaftar</h1>
          <p style={{ fontSize: "0.88rem", color: "#334155", lineHeight: 1.55 }}>
            Gunakan tombol <strong>Masuk</strong> di bagian atas dengan email admin terdaftar untuk membuka dashboard operasional.
          </p>
          <div style={{ display: "flex", gap: "10px", justifyContent: "center", flexWrap: "wrap", marginTop: "4px" }}>
            <button
              type="button"
              className="cta-btn"
              onClick={() => window.dispatchEvent(new Event("ttm-open-auth"))}
            >
              Masuk Sekarang
            </button>
            <Link href="/kendaraan" className="secondary-btn" style={{ display: "inline-flex", alignItems: "center" }}>
              Kembali ke Katalog
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const pendingAccCount = bookings.filter((b) => b.status === "MENUNGGU_VERIFIKASI").length;
  const confirmedCount = bookings.filter((b) => b.status === "DIKONFIRMASI" || b.status === "BERJALAN").length;
  const archiveCount = bookings.length - pendingAccCount - confirmedCount;
  const openCases = cases.filter((c) => c.status === "OPEN" || c.status === "IN_PROGRESS");
  const openCasesCount = openCases.length;
  const visibleBookings = bookings.filter((b) => {
    if (bookingFilter === "PENDING_ACC") return b.status === "MENUNGGU_VERIFIKASI";
    if (bookingFilter === "ACTIVE") return b.status === "DIKONFIRMASI" || b.status === "BERJALAN";
    if (bookingFilter === "ARCHIVE") {
      return b.status !== "MENUNGGU_VERIFIKASI" && b.status !== "DIKONFIRMASI" && b.status !== "BERJALAN";
    }
    return true;
  });

  return (
    <div className="container admin-page-wrap">
      <div className="glass-panel-light admin-shell">
        {/* Header */}
        <div className="admin-header">
          <div style={{ minWidth: 0 }}>
            <h1 className="admin-title">Sistem Operasional Admin</h1>
            <p className="admin-subtitle">
              {staff.full_name} &middot; <strong>{staff.role}</strong> ({staff.email})
            </p>
          </div>
          <div className="admin-header-actions">
            <button type="button" className="secondary-btn" onClick={() => refreshAll()}>
              Segarkan Data
            </button>
          </div>
        </div>

        {/* 4-Tile Scannable Operational Overview */}
        <div className="admin-kpi-grid">
          <button
            type="button"
            className="admin-kpi-card"
            onClick={() => {
              setTab("bookings");
              setBookingFilter(pendingAccCount > 0 ? "PENDING_ACC" : "ACTIVE");
            }}
          >
            <span className="admin-kpi-label">Perlu ACC</span>
            <strong className="admin-kpi-val" style={{ color: pendingAccCount > 0 ? "#b45309" : "#0f766e" }}>
              {pendingAccCount}
            </strong>
            <span className="admin-kpi-sub">{confirmedCount} aktif / kembali</span>
          </button>

          <button type="button" className="admin-kpi-card" onClick={() => setTab("wa")}>
            <span className="admin-kpi-label">Tugas WhatsApp</span>
            <strong className="admin-kpi-val" style={{ color: "#0369a1" }}>{waTasks.length}</strong>
            <span className="admin-kpi-sub">Pesan siap kirim</span>
          </button>

          <button type="button" className="admin-kpi-card" onClick={() => setTab("cases")}>
            <span className="admin-kpi-label">Kasus Aktif</span>
            <strong className="admin-kpi-val" style={{ color: openCasesCount > 0 ? "#b91c1c" : "#0f766e" }}>
              {openCasesCount}
            </strong>
            <span className="admin-kpi-sub">{cases.length} total laporan kasus</span>
          </button>

          <button type="button" className="admin-kpi-card" onClick={() => setTab("finance")}>
            <span className="admin-kpi-label">Sisa Ruang DB</span>
            <strong className="admin-kpi-val" style={{ color: "#0f766e" }}>
              {dbStats ? `${dbStats.remaining_percent.toFixed(1)}%` : "—"}
            </strong>
            <span className="admin-kpi-sub">
              {dbStats ? `${dbStats.remaining_pretty} tersisa` : "Memuat Neon..."}
            </span>
          </button>
        </div>

        {/* Responsive Tab Rail */}
        <div className="admin-tabs" role="tablist" aria-label="Menu operasional admin">
          {(
            [
              ["bookings", `Pesanan (${bookings.length})`],
              ["schedule", "Jadwal"],
              ["wa", `WhatsApp (${waTasks.length})`],
              ["handover", "Serah Terima"],
              ["cases", `Kasus (${cases.length})`],
              ["finance", "Keuangan & DB"],
              ["security", "Keamanan TOTP"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={`admin-tab-btn ${tab === id ? "active" : ""}`}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {error && <div className="error-box" style={{ marginTop: "12px" }}>{error}</div>}
        {msg && <div className="info-box" style={{ marginTop: "12px" }}>{msg}</div>}

        {openCasesCount > 0 && tab !== "cases" && (
          <div
            className="error-box"
            style={{
              marginTop: "12px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "10px",
            }}
          >
            <div>
              <strong>⚠ Perhatian: Terdapat {openCasesCount} Kasus Aktif yang Memerlukan Tindak Lanjut!</strong>
              <div style={{ fontSize: "0.8rem", marginTop: "2px" }}>
                Kasus terbuka: {openCases.map((c) => `${c.booking_code} (${formatCaseKind(c.kind).label})`).join(", ")}.
              </div>
            </div>
            <button
              type="button"
              className="danger-btn admin-btn-sm"
              onClick={() => setTab("cases")}
            >
              Tangani Kasus Sekarang →
            </button>
          </div>
        )}

        {docPreviewUrl && (
          <div className="glass-subcard admin-card" style={{ marginTop: "12px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap", marginBottom: "8px" }}>
              <strong style={{ fontSize: "0.86rem" }}>Pratinjau Dokumen (Tautan aktif 5 menit)</strong>
              <button type="button" className="secondary-btn" onClick={() => setDocPreviewUrl(null)}>
                Tutup
              </button>
            </div>
            <img
              src={docPreviewUrl}
              alt="Dokumen Identitas"
              style={{ width: "100%", maxWidth: "480px", maxHeight: "360px", objectFit: "contain", borderRadius: "10px", display: "block" }}
            />
          </div>
        )}

        {/* TAB 1: BOOKINGS */}
        {tab === "bookings" && (
          <div className="admin-stack">
            <div className="admin-filter-row" role="group" aria-label="Filter status pesanan">
              {(
                [
                  ["PENDING_ACC", `Perlu ACC (${pendingAccCount})`],
                  ["ACTIVE", `Aktif & Pengembalian (${confirmedCount})`],
                  ["ARCHIVE", `Selesai & Arsip (${archiveCount})`],
                  ["ALL", `Semua (${bookings.length})`],
                ] as const
              ).map(([fid, flabel]) => (
                <button
                  key={fid}
                  type="button"
                  className={`admin-filter-chip ${bookingFilter === fid ? "active" : ""}`}
                  onClick={() => setBookingFilter(fid)}
                >
                  {flabel}
                </button>
              ))}
            </div>

            {visibleBookings.length === 0 && (
              <div className="glass-subcard admin-card" style={{ textAlign: "center", color: "#475569" }}>
                Tidak ada pesanan pada filter ini.
              </div>
            )}
            {visibleBookings.map((b) => {
              const badge = formatAccBadge(b.status);
              const badgeColors =
                badge.tone === "ok"
                  ? { bg: "rgba(20, 184, 166, 0.16)", color: "#0f766e" }
                  : badge.tone === "bad"
                    ? { bg: "rgba(220, 38, 38, 0.14)", color: "#b91c1c" }
                    : { bg: "rgba(245, 158, 11, 0.18)", color: "#92400e" };
              const bookingCases = cases.filter(
                (c) => c.booking_code === b.code && (c.status === "OPEN" || c.status === "IN_PROGRESS")
              );

              return (
                <article key={b.id} className="glass-subcard admin-card">
                  <div className="admin-card-head">
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <code className="admin-code-chip">{b.code}</code>
                        <span
                          className="admin-status-chip"
                          style={{ background: badgeColors.bg, color: badgeColors.color }}
                        >
                          {badge.label}
                        </span>
                        {bookingCases.map((bc) => (
                          <button
                            key={bc.id}
                            type="button"
                            onClick={() => setTab("cases")}
                            style={{
                              padding: "3px 10px",
                              borderRadius: "99px",
                              background: "#fee2e2",
                              color: "#991b1b",
                              border: "1px solid #f87171",
                              fontSize: "0.73rem",
                              fontWeight: 800,
                              cursor: "pointer",
                            }}
                          >
                            ⚠ KASUS: {formatCaseKind(bc.kind).label} →
                          </button>
                        ))}
                      </div>
                      <div style={{ fontWeight: 800, fontSize: "0.98rem", marginTop: "6px" }}>
                        {b.vehicle_name} <span style={{ color: "#475569", fontWeight: 600 }}>({b.vehicle_plate})</span>
                      </div>
                      <div className="admin-meta-line">
                        {b.customer_name} &middot; {b.customer_phone}
                      </div>
                      <div className="admin-meta-line">
                        {formatDateCompact(b.start_at)} s.d. {formatDateCompact(b.end_at)} ({b.rental_days} hari)
                      </div>
                    </div>

                    <div className="admin-price-col">
                      <div style={{ fontSize: "1rem", fontWeight: 800, color: "#091d30" }}>
                        {idr(b.total_idr)}
                      </div>
                      <div style={{ fontSize: "0.78rem", color: "#475569" }}>
                        Deposit {idr(b.deposit_idr)}
                      </div>
                      {b.rental_days > 2 && (
                        <div style={{ fontSize: "0.74rem", color: "#0369a1", fontWeight: 700, marginTop: "2px" }}>
                          &gt;2 hr: +{b.rental_days - 2} hr (+{idr(Math.round((b.total_idr / b.rental_days) * (b.rental_days - 2)))})
                        </div>
                      )}
                    </div>
                  </div>

                  {(b.status === "DIKONFIRMASI" || b.status === "BERJALAN") && (() => {
                    const perDayIdr = Math.round(b.total_idr / Math.max(1, b.rental_days));
                    const penalty = calculateReturnPenalty({
                      endAtIso: b.end_at,
                      dailyRateIdr: perDayIdr,
                    });
                    const isReturning = returnTargetId === b.id;
                    return (
                      <div
                        style={{
                          marginTop: "10px",
                          paddingTop: "10px",
                          borderTop: "1px solid rgba(148,163,184,0.3)",
                          display: "grid",
                          gap: "8px",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                          <span style={{ fontSize: "0.82rem", color: penalty.status === "LATE" ? "#b91c1c" : "#0f766e", fontWeight: 700 }}>
                            Pengembalian: {formatDateCompact(b.end_at)}
                            {penalty.status === "LATE"
                              ? ` · Terlambat ${penalty.billableLateHours} jam (est. denda ${idr(penalty.lateFeeIdr)})`
                              : " · Sesuai jadwal"}
                          </span>
                          <div className="admin-action-row">
                            {b.status === "DIKONFIRMASI" && (
                              <button
                                type="button"
                                className="secondary-btn admin-btn-sm"
                                disabled={retBusy}
                                onClick={() => startRental(b.id)}
                              >
                                Serahkan Unit (Mulai Sewa)
                              </button>
                            )}
                            <button
                              type="button"
                              className="cta-btn admin-btn-sm"
                              disabled={retBusy}
                              onClick={() => {
                                setReturnTargetId(isReturning ? null : b.id);
                                setRetDamage(false);
                                setRetDamageNote("");
                              }}
                            >
                              {isReturning ? "Tutup Form Kembali" : "Proses Pengembalian"}
                            </button>
                          </div>
                        </div>

                        {isReturning && (
                          <div className="info-box" style={{ display: "grid", gap: "8px" }}>
                            <strong style={{ fontSize: "0.86rem" }}>
                              Verifikasi Pengembalian {b.code} ({b.rental_days} hari)
                            </strong>
                            <div className="form-two-col">
                              <div className="field-group">
                                <label className="field-label-dark">Odometer Kembali (km)</label>
                                <input
                                  type="number"
                                  className="solid-input"
                                  value={retOdo}
                                  onChange={(e) => setRetOdo(e.target.value)}
                                />
                              </div>
                              <div className="field-group">
                                <label className="field-label-dark">Level BBM (0-8)</label>
                                <input
                                  type="number"
                                  min={0}
                                  max={8}
                                  className="solid-input"
                                  value={retFuel}
                                  onChange={(e) => setRetFuel(e.target.value)}
                                />
                              </div>
                            </div>
                            <label style={{ display: "flex", gap: "8px", alignItems: "center", fontSize: "0.84rem", fontWeight: 700, color: "#0f766e" }}>
                              <input
                                type="checkbox"
                                checked={retMakeAvailableNow && !retDamage}
                                disabled={retDamage}
                                onChange={(e) => setRetMakeAvailableNow(e.target.checked)}
                              />
                              <span>✓ Langsung jadikan kendaraan TERSEDIA KEMBALI di Katalog (Siap Disewa)</span>
                            </label>
                            <label style={{ display: "flex", gap: "8px", alignItems: "center", fontSize: "0.84rem" }}>
                              <input
                                type="checkbox"
                                checked={retDamage}
                                onChange={(e) => {
                                  setRetDamage(e.target.checked);
                                  if (e.target.checked) setRetMakeAvailableNow(false);
                                }}
                              />
                              <span>Ada kerusakan (tahan deposit &amp; masuk perawatan 2 hari)</span>
                            </label>
                            {retDamage && (
                              <input
                                className="solid-input"
                                placeholder="Catatan kerusakan unit"
                                value={retDamageNote}
                                onChange={(e) => setRetDamageNote(e.target.value)}
                              />
                            )}
                            <div style={{ fontSize: "0.78rem", color: "#334155" }}>
                              {penalty.lateFeeIdr > 0
                                ? `Denda keterlambatan otomatis: ${idr(penalty.lateFeeIdr)} (${penalty.billableLateHours} jam lewat toleransi 60 menit).`
                                : "Tepat waktu (0 denda). Deposit refundable akan otomatis diproses kembali jika tanpa kerusakan."}
                            </div>
                            <div className="admin-action-row">
                              <button
                                type="button"
                                className="cta-btn admin-btn-sm"
                                disabled={retBusy}
                                onClick={() => completeQuickReturn(b.id)}
                              >
                                {retBusy ? "Menyimpan..." : "Selesaikan Pengembalian"}
                              </button>
                              <button
                                type="button"
                                className="secondary-btn admin-btn-sm"
                                disabled={retBusy}
                                onClick={() => setReturnTargetId(null)}
                              >
                                Batal
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {b.documents.length > 0 && (
                    <div className="admin-doc-list">
                      {b.documents.map((d) => {
                        const isRejecting = rejectTarget?.docId === d.id;
                        const docSt = formatDocStatusLabel(d.status);
                        return (
                          <div key={d.id} className="admin-doc-row">
                            <div className="admin-doc-top">
                              <div style={{ minWidth: 0 }}>
                                <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                                  <strong style={{ fontSize: "0.86rem" }}>
                                    {formatDocType(d.doc_type)} #{d.attempt_no}
                                  </strong>
                                  <span
                                    className="admin-status-chip"
                                    style={{ background: docSt.bg, color: docSt.color, fontSize: "0.72rem" }}
                                  >
                                    {docSt.label}
                                  </span>
                                </div>
                                {(d.nik_masked || d.sim_class) && (
                                  <div style={{ fontSize: "0.78rem", color: "#475569", marginTop: "3px" }}>
                                    {d.nik_masked ? `NIK ${d.nik_masked}` : ""}
                                    {d.sim_class ? `SIM ${d.sim_class} (berlaku s.d. ${d.sim_expiry})` : ""}
                                  </div>
                                )}
                                {d.reject_reason_code && (
                                  <div style={{ color: "#b91c1c", fontSize: "0.78rem", marginTop: "3px" }}>
                                    Ditolak: {formatRejectReason(d.reject_reason_code)}
                                    {d.reject_note && d.reject_note !== formatRejectReason(d.reject_reason_code)
                                      ? ` (${d.reject_note})`
                                      : ""}
                                  </div>
                                )}
                              </div>

                              <div className="admin-action-row">
                                <button type="button" className="secondary-btn admin-btn-sm" onClick={() => viewDoc(d.id)}>
                                  Lihat
                                </button>
                                {b.status === "MENUNGGU_VERIFIKASI" && d.status === "UPLOADED" && (
                                  <>
                                    <button
                                      type="button"
                                      className="cta-btn admin-btn-sm"
                                      onClick={() => decideDoc(b.id, d.id, "APPROVE")}
                                    >
                                      ACC
                                    </button>
                                    <button
                                      type="button"
                                      className="danger-btn admin-btn-sm"
                                      onClick={() => {
                                        setRejectTarget({ bookingId: b.id, docId: d.id, docType: d.doc_type });
                                        setRejectReason(
                                          d.doc_type === "BUKTI_TRANSFER" ? "PAYMENT_NOT_RECEIVED" : "BLUR"
                                        );
                                        setRejectNote("");
                                      }}
                                    >
                                      Tolak
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>

                            {isRejecting && (
                              <div className="error-box" style={{ display: "grid", gap: "8px", marginTop: "6px" }}>
                                <div style={{ fontWeight: 700, fontSize: "0.84rem" }}>
                                  Alasan penolakan ({formatDocType(d.doc_type)}):
                                </div>
                                <select
                                  className="solid-input"
                                  value={rejectReason}
                                  onChange={(e) => setRejectReason(e.target.value as RejectReasonCode)}
                                >
                                  {REJECT_REASONS.map((r) => (
                                    <option key={r.code} value={r.code}>
                                      {r.label}
                                    </option>
                                  ))}
                                </select>
                                <input
                                  className="solid-input"
                                  placeholder="Catatan tambahan (wajib jika pilih 'Alasan lainnya')"
                                  value={rejectNote}
                                  onChange={(e) => setRejectNote(e.target.value)}
                                />
                                <div className="admin-action-row">
                                  <button
                                    type="button"
                                    className="danger-btn admin-btn-sm"
                                    onClick={() =>
                                      decideDoc(b.id, d.id, "REJECT", {
                                        reason_code: rejectReason,
                                        note: rejectNote,
                                      })
                                    }
                                  >
                                    Konfirmasi Tolak
                                  </button>
                                  <button
                                    type="button"
                                    className="secondary-btn admin-btn-sm"
                                    onClick={() => setRejectTarget(null)}
                                  >
                                    Batal
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}

        {/* TAB 2: SCHEDULE */}
        {tab === "schedule" && (
          <div className="admin-stack">
            <div className="admin-card-head">
              <strong style={{ fontSize: "1rem" }}>Jadwal Sewa &amp; Perawatan: {formatMonthLabelId(schedMonth)}</strong>
              <div className="admin-action-row">
                <button type="button" className="secondary-btn admin-btn-sm" onClick={() => setSchedMonth((m) => shiftMonth(m, -1))}>
                  ← Sebelumnya
                </button>
                <button type="button" className="secondary-btn admin-btn-sm" onClick={() => setSchedMonth((m) => shiftMonth(m, 1))}>
                  Berikutnya →
                </button>
              </div>
            </div>

            <form onSubmit={createMaintenanceBlock} className="glass-subcard admin-card admin-block-form">
              <div className="field-group">
                <label htmlFor="blk-v" className="field-label-dark">Armada</label>
                <select id="blk-v" className="solid-input" value={blockVehicleId} onChange={(e) => setBlockVehicleId(e.target.value)}>
                  <option value="">Pilih unit armada</option>
                  {scheduleVehicles.map((v) => (
                    <option key={v.id} value={v.id}>{v.name} ({v.plate_no})</option>
                  ))}
                </select>
              </div>
              <div className="field-group">
                <label htmlFor="blk-s" className="field-label-dark">Dari Tanggal</label>
                <input id="blk-s" type="date" className="solid-input" value={blockStart} onChange={(e) => setBlockStart(e.target.value)} />
              </div>
              <div className="field-group">
                <label htmlFor="blk-e" className="field-label-dark">Sampai Tanggal</label>
                <input id="blk-e" type="date" className="solid-input" value={blockEnd} onChange={(e) => setBlockEnd(e.target.value)} />
              </div>
              <button type="submit" className="cta-btn">Tambah Blok Perawatan</button>
            </form>

            <div className="admin-stack" style={{ marginTop: 0 }}>
              {scheduleVehicles.map((v) => (
                <div key={v.id} className="glass-subcard admin-card">
                  <div className="admin-card-head">
                    <div>
                      <strong>{v.name}</strong> <span style={{ color: "#475569" }}>({v.plate_no}) &middot; {v.partner_name}</span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <span
                        className="admin-status-chip"
                        style={{
                          background: v.blocks.length === 0 ? "rgba(20, 184, 166, 0.15)" : "rgba(14, 165, 233, 0.15)",
                          color: v.blocks.length === 0 ? "#0f766e" : "#0369a1",
                        }}
                      >
                        {v.blocks.length === 0 ? "✓ Tersedia Penuh" : `${v.blocks.length} jadwal terkunci`}
                      </span>
                      {v.blocks.length > 0 && (
                        <button
                          type="button"
                          className="cta-btn admin-btn-sm"
                          onClick={() => void releaseVehicleBlocks(v.id, undefined, v.name)}
                        >
                          ✓ Jadikan Unit Tersedia Sekarang
                        </button>
                      )}
                    </div>
                  </div>
                  {v.blocks.length > 0 && (
                    <div style={{ display: "grid", gap: "6px", marginTop: "8px" }}>
                      {v.blocks.map((b) => (
                        <div key={b.id} className="admin-doc-row" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                          <span style={{ fontSize: "0.84rem" }}>
                            <strong>{formatShortDateId(b.start_date)} s.d. {formatShortDateId(b.end_date)}</strong>{" "}
                            ({diffDaysYmd(b.start_date, b.end_date)} hari)
                            {b.booking_code ? ` · ${b.booking_code} (${b.customer_name})` : " · Perawatan armada"}
                          </span>
                          <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                            <span
                              className="admin-status-chip"
                              style={{
                                fontSize: "0.72rem",
                                background:
                                  b.kind === "CONFIRMED"
                                    ? "rgba(20, 184, 166, 0.16)"
                                    : b.kind === "HOLD"
                                      ? "rgba(245, 158, 11, 0.18)"
                                      : "rgba(225, 29, 72, 0.14)",
                                color:
                                  b.kind === "CONFIRMED"
                                    ? "#0f766e"
                                    : b.kind === "HOLD"
                                      ? "#92400e"
                                      : "#9f1239",
                              }}
                            >
                              {b.kind === "CONFIRMED" ? "Dipesan (ACC)" : b.kind === "HOLD" ? "Ditahan" : "Perawatan"}
                            </span>
                            <button
                              type="button"
                              className="secondary-btn admin-btn-sm"
                              style={{ minHeight: "28px", padding: "0 10px", fontSize: "0.74rem" }}
                              onClick={() => void releaseVehicleBlocks(v.id, b.id, v.name)}
                            >
                              Lepas Blok / Tersedia
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: WHATSAPP TASKS */}
        {tab === "wa" && (
          <div className="admin-stack">
            {waTasks.length === 0 && (
              <div className="glass-subcard admin-card" style={{ textAlign: "center", color: "#475569" }}>
                Tidak ada tugas WhatsApp tertunda.
              </div>
            )}
            {waTasks.map((t) => {
              const tpl = formatWaTemplate(t.template);
              const cleanMessage = normalizeOriginText(t.payload.message_text);
              const safeWaUrl = normalizeWaHref(t.payload.wa_url, t.payload.recipient, cleanMessage);
              const tplStyle =
                tpl.tone === "ok"
                  ? { bg: "rgba(20, 184, 166, 0.16)", color: "#0f766e" }
                  : tpl.tone === "bad"
                    ? { bg: "rgba(220, 38, 38, 0.14)", color: "#b91c1c" }
                    : { bg: "rgba(14, 165, 233, 0.16)", color: "#0369a1" };

              return (
                <article key={t.id} className="glass-subcard admin-card">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <span className="admin-status-chip" style={{ background: tplStyle.bg, color: tplStyle.color }}>
                      {tpl.label}
                    </span>
                    <strong style={{ fontSize: "0.86rem", color: "#091d30" }}>
                      {t.payload.recipient ?? "Tanpa nomor"}
                    </strong>
                  </div>

                  <p className="admin-wa-message">{cleanMessage}</p>

                  <div className="admin-wa-actions">
                    {safeWaUrl && (
                      <a
                        href={safeWaUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="cta-btn"
                        style={{ display: "inline-flex", alignItems: "center", justifyContent: "center" }}
                      >
                        Buka WhatsApp
                      </a>
                    )}
                    <button type="button" className="secondary-btn" onClick={() => markTaskDone(t.id)}>
                      Tandai Terkirim
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* TAB 4: HANDOVER */}
        {tab === "handover" && (
          <form onSubmit={submitHandover} className="admin-stack" style={{ maxWidth: "740px" }}>
            <div className="info-box" style={{ display: "grid", gap: "6px", fontSize: "0.84rem" }}>
              <strong style={{ fontSize: "0.94rem" }}>
                Apa fungsi Tab Serah Terima (Berita Acara Pemeriksaan Fisik Kendaraan)?
              </strong>
              <div>
                Formulir ini digunakan petugas/admin saat <strong>Menyerahkan Kendaraan ke Penyewa (PICKUP)</strong> dan saat{" "}
                <strong>Menerima Pengembalian Kendaraan (RETURN)</strong> untuk mencatat kilometer odometer, sisa BBM, foto fisik, tanda tangan penyewa, serta memeriksa 7 komponen utama kendaraan.
              </div>
              <div style={{ color: "#0f766e", fontWeight: 700 }}>
                • Jika ada komponen yang dipilih &ldquo;⚠ Bermasalah / Rusak&rdquo; saat Pengembalian (RETURN), sistem akan otomatis membuka Tiket Kasus Kerusakan di tab Kasus dan menahan pencairan deposit penyewa.
              </div>
            </div>

            <div className="form-two-col">
              <div className="field-group">
                <label htmlFor="h-booking" className="field-label-dark">1. Pilih Pesanan Aktif</label>
                <select id="h-booking" className="solid-input" value={hBookingId} onChange={(e) => setHBookingId(e.target.value)}>
                  <option value="">-- Pilih Pesanan (Status Dikonfirmasi / Berjalan) --</option>
                  {bookings
                    .filter((b) => b.status === "DIKONFIRMASI" || b.status === "BERJALAN")
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.code} ({b.status === "DIKONFIRMASI" ? "Siap Ambil" : "Sedang Disewa"}) — {b.vehicle_name} ({b.customer_name})
                      </option>
                    ))}
                </select>
              </div>
              <div className="field-group">
                <label htmlFor="h-kind" className="field-label-dark">2. Tahap Serah Terima</label>
                <select id="h-kind" className="solid-input" value={hKind} onChange={(e) => setHKind(e.target.value as "PICKUP" | "RETURN")}>
                  <option value="PICKUP">Penyerahan Awal ke Penyewa (Ambil Unit / PICKUP)</option>
                  <option value="RETURN">Pengembalian Unit dari Penyewa (Selesai Sewa / RETURN)</option>
                </select>
              </div>
            </div>

            <div className="form-two-col">
              <div className="field-group">
                <label htmlFor="h-odo" className="field-label-dark">3. Angka Odometer Saat Ini (km)</label>
                <input id="h-odo" type="number" className="solid-input" value={hOdo} onChange={(e) => setHOdo(e.target.value)} />
              </div>
              <div className="field-group">
                <label htmlFor="h-fuel" className="field-label-dark">4. Indikator Level BBM (0 = Kosong s.d. 8 = Penuh)</label>
                <input id="h-fuel" type="number" min={0} max={8} className="solid-input" value={hFuel} onChange={(e) => setHFuel(e.target.value)} />
              </div>
            </div>

            <div className="glass-subcard admin-card" style={{ display: "grid", gap: "10px" }}>
              <div>
                <div className="field-label-dark" style={{ fontSize: "0.94rem" }}>
                  5. Checklist Pemeriksaan Fisik 7 Komponen Kendaraan
                </div>
                <div style={{ fontSize: "0.78rem", color: "#475569", marginTop: "2px" }}>
                  Panduan Status: <strong style={{ color: "#0f766e" }}>✓ Normal / Baik</strong> (komponen berfungsi &amp; utuh) &middot;{" "}
                  <strong style={{ color: "#b91c1c" }}>⚠ Bermasalah / Rusak</strong> (ada lecet, rusak, atau kurang — wajib isi catatan) &middot;{" "}
                  <strong style={{ color: "#475569" }}>— Tidak Berlaku</strong> (komponen tidak ada di jenis kendaraan ini).
                </div>
              </div>

              {CHECKLIST_KEYS.map((item) => {
                const val = checklist[item.key] ?? "OK";
                return (
                  <div
                    key={item.key}
                    style={{
                      display: "grid",
                      gap: "8px",
                      padding: "10px 12px",
                      background:
                        val === "NOT_OK"
                          ? "rgba(254, 226, 226, 0.85)"
                          : val === "NA"
                            ? "rgba(241, 245, 249, 0.85)"
                            : "rgba(255, 255, 255, 0.88)",
                      border:
                        val === "NOT_OK"
                          ? "1.5px solid #f87171"
                          : val === "NA"
                            ? "1px solid #cbd5e1"
                            : "1px solid rgba(20, 184, 166, 0.4)",
                      borderRadius: "12px",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "10px", flexWrap: "wrap" }}>
                      <div style={{ flex: "1 1 220px" }}>
                        <div style={{ fontSize: "0.88rem", fontWeight: 800, color: "#0f172a" }}>{item.label}</div>
                        <div style={{ fontSize: "0.76rem", color: "#475569", marginTop: "2px" }}>{item.desc}</div>
                      </div>

                      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }} role="group" aria-label={`Status ${item.label}`}>
                        {(
                          [
                            { code: "OK", text: "✓ Normal / Baik", activeBg: "#0d9488", activeColor: "#ffffff" },
                            { code: "NOT_OK", text: "⚠ Bermasalah / Rusak", activeBg: "#dc2626", activeColor: "#ffffff" },
                            { code: "NA", text: "— Tidak Berlaku", activeBg: "#475569", activeColor: "#ffffff" },
                          ] as const
                        ).map((opt) => {
                          const active = val === opt.code;
                          return (
                            <button
                              key={opt.code}
                              type="button"
                              onClick={() => setChecklist({ ...checklist, [item.key]: opt.code })}
                              style={{
                                minHeight: "32px",
                                padding: "0 10px",
                                borderRadius: "8px",
                                fontSize: "0.76rem",
                                fontWeight: 800,
                                cursor: "pointer",
                                border: active ? `1.5px solid ${opt.activeBg}` : "1px solid #cbd5e1",
                                background: active ? opt.activeBg : "#ffffff",
                                color: active ? opt.activeColor : "#334155",
                              }}
                            >
                              {opt.text}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {val === "NOT_OK" && (
                      <div style={{ display: "grid", gap: "4px" }}>
                        <label className="field-label-dark" style={{ fontSize: "0.76rem", color: "#991b1b" }}>
                          Wajib isi detail kerusakan / masalah pada {item.label} (min. 5 karakter):
                        </label>
                        <input
                          className="solid-input"
                          placeholder={item.placeholder}
                          value={checklistNotes[item.key] ?? ""}
                          onChange={(e) => setChecklistNotes({ ...checklistNotes, [item.key]: e.target.value })}
                          style={{ borderColor: "#f87171", background: "#ffffff" }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="field-group">
              <label htmlFor="h-photos" className="field-label-dark">
                6. Foto Bukti Kondisi Kendaraan (Pilih 1 s.d. 10 foto JPEG/PNG — depan, belakang, samping, odometer)
              </label>
              <input id="h-photos" type="file" multiple accept="image/jpeg,image/png" className="solid-input" onChange={(e) => setHPhotos(e.target.files)} />
            </div>

            <div className="field-group">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <label className="field-label-dark">7. Tanda Tangan Persetujuan Penyewa di Layar</label>
                <button type="button" className="secondary-btn admin-btn-sm" onClick={clearCanvas}>
                  Hapus Coretan
                </button>
              </div>
              <canvas
                ref={canvasRef}
                width={420}
                height={130}
                style={{
                  width: "100%",
                  maxWidth: "420px",
                  height: "130px",
                  border: "1px solid #94a3b8",
                  borderRadius: "12px",
                  background: "#fff",
                  touchAction: "none",
                }}
                onPointerDown={(e) => {
                  setDrawing(true);
                  const canvas = canvasRef.current;
                  const ctx = canvas?.getContext("2d");
                  if (!canvas || !ctx) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const sx = canvas.width / rect.width;
                  const sy = canvas.height / rect.height;
                  ctx.lineWidth = 2;
                  ctx.beginPath();
                  ctx.moveTo((e.clientX - rect.left) * sx, (e.clientY - rect.top) * sy);
                }}
                onPointerMove={(e) => {
                  if (!drawing) return;
                  const canvas = canvasRef.current;
                  const ctx = canvas?.getContext("2d");
                  if (!canvas || !ctx) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const sx = canvas.width / rect.width;
                  const sy = canvas.height / rect.height;
                  ctx.lineTo((e.clientX - rect.left) * sx, (e.clientY - rect.top) * sy);
                  ctx.stroke();
                }}
                onPointerUp={() => setDrawing(false)}
                onPointerLeave={() => setDrawing(false)}
              />
            </div>

            {hKind === "RETURN" && (
              <div className="glass-subcard admin-card" style={{ display: "grid", gap: "8px", border: "1px solid #fca5a5" }}>
                <label style={{ display: "flex", gap: "8px", alignItems: "center", fontSize: "0.88rem", fontWeight: 700, color: "#991b1b" }}>
                  <input
                    type="checkbox"
                    checked={hDamage || Object.values(checklist).includes("NOT_OK")}
                    onChange={(e) => setHDamage(e.target.checked)}
                  />
                  <span>Tandai Ada Kerusakan / Klaim Deposit (Otomatis Buka Kasus Kerusakan &amp; Tahan Deposit)</span>
                </label>
                {(hDamage || Object.values(checklist).includes("NOT_OK")) && (
                  <input
                    className="solid-input"
                    placeholder="Tambahkan ringkasan kerusakan atau estimasi biaya perbaikan (opsional jika sudah diisi di checklist)"
                    value={hDamageNote}
                    onChange={(e) => setHDamageNote(e.target.value)}
                  />
                )}
              </div>
            )}

            <button type="submit" className="cta-btn">
              {hKind === "PICKUP"
                ? "Simpan Berita Acara Penyerahan Awal (Mulai Masa Sewa)"
                : "Simpan Berita Acara Pengembalian Unit (Selesaikan Sewa)"}
            </button>
          </form>
        )}

        {/* TAB 5: CASES */}
        {tab === "cases" && (
          <div className="admin-stack">
            <div className="info-box" style={{ display: "grid", gap: "8px", fontSize: "0.84rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
                <strong style={{ fontSize: "0.95rem" }}>
                  Pusat Penanganan Kasus, Denda Keterlambatan &amp; Klaim Deposit
                </strong>
                <button
                  type="button"
                  className="cta-btn admin-btn-sm"
                  onClick={() => setShowNewCaseForm((v) => !v)}
                >
                  {showNewCaseForm ? "Tutup Form Laporan" : "+ Buat Laporan Kasus Baru"}
                </button>
              </div>
              <div>
                <strong>Bagaimana sistem mengetahui jika ada kasus?</strong> Kasus tercatat melalui <strong>3 jalur</strong>:
              </div>
              <div style={{ display: "grid", gap: "3px", color: "#1e293b" }}>
                <div>
                  1. <strong>Otomatis dari Keterlambatan Pengembalian (&gt;60 Menit):</strong> Saat unit dikembalikan melewati jam kembali + toleransi 60 menit, sistem otomatis membuka kasus <em>Keterlambatan Pengembalian</em> dengan perhitungan denda 10%/jam.
                </div>
                <div>
                  2. <strong>Otomatis dari Checklist Fisik &ldquo;⚠ Bermasalah / Rusak&rdquo;:</strong> Saat pengembalian kendaraan memiliki komponen bermasalah atau dicentang <em>Ada Kerusakan</em>, sistem otomatis membuka kasus <em>Kerusakan Fisik / Komponen</em> dan menahan deposit.
                </div>
                <div>
                  3. <strong>Laporan Manual Admin:</strong> Jika penyewa melaporkan kecelakaan, kehilangan helm/STNK, atau kendala di jalan via WhatsApp, klik tombol <strong>&ldquo;+ Buat Laporan Kasus Baru&rdquo;</strong> di kanan atas.
                </div>
              </div>
            </div>

            {showNewCaseForm && (
              <form
                onSubmit={handleCreateManualCase}
                className="glass-subcard admin-card"
                style={{ display: "grid", gap: "10px", border: "1.5px solid #0e8fa6" }}
              >
                <strong style={{ fontSize: "0.94rem", color: "#0b2545" }}>
                  Formulir Laporan Kasus / Insiden Baru
                </strong>
                <div className="form-two-col">
                  <div className="field-group">
                    <label htmlFor="nc-booking" className="field-label-dark">Pilih Pesanan Terkait</label>
                    <select
                      id="nc-booking"
                      className="solid-input"
                      value={newCaseBookingId}
                      onChange={(e) => setNewCaseBookingId(e.target.value)}
                    >
                      <option value="">-- Pilih Kode Pesanan --</option>
                      {bookings.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.code} — {b.vehicle_name} ({b.customer_name} · Deposit {idr(b.deposit_idr)})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="field-group">
                    <label htmlFor="nc-kind" className="field-label-dark">Kategori Kasus</label>
                    <select
                      id="nc-kind"
                      className="solid-input"
                      value={newCaseKind}
                      onChange={(e) => setNewCaseKind(e.target.value as typeof newCaseKind)}
                    >
                      <option value="DAMAGE">Kerusakan Fisik / Komponen Kendaraan</option>
                      <option value="LATE_RETURN">Keterlambatan Pengembalian Unit</option>
                      <option value="LOSS">Kehilangan Perlengkapan (Helm / STNK / Kunci)</option>
                      <option value="ACCIDENT">Kecelakaan Lalu Lintas</option>
                      <option value="COMPLAINT">Keluhan Pelanggan / Kendala Lapangan</option>
                      <option value="OTHER">Kasus Operasional Lainnya</option>
                    </select>
                  </div>
                </div>

                <div className="form-two-col">
                  <div className="field-group">
                    <label htmlFor="nc-sev" className="field-label-dark">Tingkat Keparahan / Prioritas</label>
                    <select
                      id="nc-sev"
                      className="solid-input"
                      value={newCaseSeverity}
                      onChange={(e) => setNewCaseSeverity(e.target.value as typeof newCaseSeverity)}
                    >
                      <option value="HIGH">Prioritas Tinggi (Kritis / Tahan Deposit)</option>
                      <option value="MEDIUM">Prioritas Sedang</option>
                      <option value="LOW">Prioritas Rendah (Catatan Ringan)</option>
                    </select>
                  </div>

                  <div className="field-group">
                    <label htmlFor="nc-amt" className="field-label-dark">Estimasi Nilai Klaim / Denda (Rp — opsional)</label>
                    <input
                      id="nc-amt"
                      type="number"
                      min={0}
                      placeholder="Contoh: 150000"
                      className="solid-input"
                      value={newCaseAmount}
                      onChange={(e) => setNewCaseAmount(e.target.value)}
                    />
                  </div>
                </div>

                <div className="field-group">
                  <label htmlFor="nc-note" className="field-label-dark">Kronologi / Rincian Masalah (Wajib)</label>
                  <input
                    id="nc-note"
                    className="solid-input"
                    placeholder="Contoh: Helm kedua hilang saat di pelabuhan / Bodi kiri lecet..."
                    value={newCaseNote}
                    onChange={(e) => setNewCaseNote(e.target.value)}
                  />
                </div>

                <div className="admin-action-row">
                  <button type="submit" className="cta-btn admin-btn-sm" disabled={caseBusy}>
                    {caseBusy ? "Menyimpan..." : "Simpan Laporan Kasus"}
                  </button>
                  <button
                    type="button"
                    className="secondary-btn admin-btn-sm"
                    onClick={() => setShowNewCaseForm(false)}
                  >
                    Batal
                  </button>
                </div>
              </form>
            )}

            {cases.length === 0 && (
              <div className="glass-subcard admin-card" style={{ textAlign: "center", color: "#475569" }}>
                Belum ada laporan kasus terbuka maupun riwayat sengketa. Seluruh transaksi berjalan normal.
              </div>
            )}

            {cases.map((c) => {
              const kindInfo = formatCaseKind(c.kind);
              const sevInfo = formatCaseSeverity(c.severity);
              const stInfo = formatCaseStatus(c.status);
              const isResolving = resolveCaseId === c.id;
              const maxDeposit = c.deposit_idr ?? 300_000;
              const currentDeduct = Number(resolveDeductIdr || c.amount_idr || 0);
              const remainingDeposit = Math.max(0, maxDeposit - currentDeduct);

              return (
                <div key={c.id} className="glass-subcard admin-card" style={{ display: "grid", gap: "10px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px", flexWrap: "wrap" }}>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <code className="admin-code-chip">{c.booking_code}</code>
                        <strong style={{ fontSize: "0.95rem", color: "#0f172a" }}>{kindInfo.label}</strong>
                        <span
                          className="admin-status-chip"
                          style={{ background: stInfo.bg, color: stInfo.color, fontSize: "0.73rem" }}
                        >
                          {stInfo.label}
                        </span>
                      </div>
                      <div style={{ fontSize: "0.78rem", color: "#475569", marginTop: "3px" }}>
                        {c.vehicle_name ? `${c.vehicle_name} (${c.vehicle_plate ?? "-"}) · ` : ""}
                        {c.customer_name ? `Penyewa: ${c.customer_name} (${c.customer_phone ?? "-"})` : kindInfo.desc}
                        {c.opened_at ? ` · Dibuka: ${formatDateCompact(c.opened_at)}` : ""}
                      </div>
                    </div>

                    <span
                      className="admin-status-chip"
                      style={{
                        background: sevInfo.bg,
                        color: sevInfo.color,
                      }}
                    >
                      {sevInfo.label}
                    </span>
                  </div>

                  {c.note && (
                    <div
                      style={{
                        padding: "8px 12px",
                        borderRadius: "10px",
                        background: "rgba(255, 255, 255, 0.85)",
                        border: "1px solid #cbd5e1",
                        fontSize: "0.84rem",
                        color: "#1e293b",
                      }}
                    >
                      <strong>Catatan / Temuan:</strong> {c.note}
                    </div>
                  )}

                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", fontSize: "0.82rem" }}>
                    <div>
                      <span>Deposit Jaminan Pesanan: <strong>{idr(maxDeposit)}</strong></span>
                      {c.amount_idr !== null && (
                        <span> &middot; Nilai Klaim/Potongan Tercatat: <strong style={{ color: "#b91c1c" }}>{idr(c.amount_idr)}</strong></span>
                      )}
                    </div>

                    <button
                      type="button"
                      className={c.status === "OPEN" || c.status === "IN_PROGRESS" ? "cta-btn admin-btn-sm" : "secondary-btn admin-btn-sm"}
                      onClick={() => {
                        if (isResolving) {
                          setResolveCaseId(null);
                        } else {
                          setResolveCaseId(c.id);
                          setResolveDeductIdr(c.amount_idr ? String(c.amount_idr) : "0");
                          setResolveStatus("RESOLVED");
                          setResolveNote(c.note ?? "");
                        }
                      }}
                    >
                      {isResolving ? "Tutup Panel" : c.status === "OPEN" || c.status === "IN_PROGRESS" ? "Tangani & Putuskan Deposit" : "Ubah Keputusan"}
                    </button>
                  </div>

                  {isResolving && (
                    <div className="info-box" style={{ display: "grid", gap: "10px" }}>
                      <strong style={{ fontSize: "0.88rem" }}>
                        Keputusan Penyelesaian Kasus &amp; Potongan Deposit ({c.booking_code})
                      </strong>
                      <div className="form-two-col">
                        <div className="field-group">
                          <label className="field-label-dark">
                            Nominal Potongan Deposit (Rp, maks. {idr(maxDeposit)})
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={maxDeposit}
                            className="solid-input"
                            value={resolveDeductIdr}
                            onChange={(e) => setResolveDeductIdr(e.target.value)}
                          />
                          <span style={{ fontSize: "0.75rem", color: "#0f766e", fontWeight: 700 }}>
                            Sisa deposit dikembalikan ke pelanggan: {idr(remainingDeposit)}
                          </span>
                        </div>

                        <div className="field-group">
                          <label className="field-label-dark">Ubah Status Kasus</label>
                          <select
                            className="solid-input"
                            value={resolveStatus}
                            onChange={(e) => setResolveStatus(e.target.value as typeof resolveStatus)}
                          >
                            <option value="IN_PROGRESS">Sedang Ditangani (IN_PROGRESS)</option>
                            <option value="RESOLVED">Selesai Ditangani &amp; Putuskan Deposit (RESOLVED)</option>
                            <option value="CLOSED">Tutup Kasus Permanen (CLOSED)</option>
                          </select>
                        </div>
                      </div>

                      <div className="field-group">
                        <label className="field-label-dark">Catatan Keputusan Admin</label>
                        <input
                          className="solid-input"
                          placeholder="Contoh: Dipotong Rp50.000 untuk perbaikan kaca spion, sisa deposit Rp250.000 direfund..."
                          value={resolveNote}
                          onChange={(e) => setResolveNote(e.target.value)}
                        />
                      </div>

                      <div className="admin-action-row">
                        <button
                          type="button"
                          className="cta-btn admin-btn-sm"
                          disabled={caseBusy}
                          onClick={() => void handleResolveCase(c.id)}
                        >
                          {caseBusy ? "Menyimpan..." : "Simpan Keputusan & Perbarui Kasus"}
                        </button>
                        <button
                          type="button"
                          className="secondary-btn admin-btn-sm"
                          onClick={() => setResolveCaseId(null)}
                        >
                          Batal
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* TAB 6: FINANCE & DATABASE DIAGRAM */}
        {tab === "finance" && (
          <div className="admin-stack">
            {dbStats && (
              <DbStorageDiagram stats={dbStats} onPrune={pruneDatabase} pruning={pruning} />
            )}

            <div className="glass-subcard admin-card" style={{ display: "grid", gap: "12px" }}>
              <h2 style={{ fontSize: "1rem", fontWeight: 800 }}>Rekonsiliasi &amp; Bagi Hasil Mitra</h2>
              <div className="field-group" style={{ maxWidth: "280px" }}>
                <label htmlFor="fin-month" className="field-label-dark">Periode Bulanan (YYYY-MM)</label>
                <input id="fin-month" className="solid-input" value={periodMonth} onChange={(e) => setPeriodMonth(e.target.value)} />
              </div>
              <div className="admin-action-row">
                <button type="button" className="cta-btn" onClick={runReconcile}>Hitung Rekonsiliasi</button>
                <button type="button" className="secondary-btn" onClick={exportCsv}>Unduh CSV Bagi Hasil</button>
                <button type="button" className="danger-btn" onClick={closePeriod}>Tutup Periode</button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 7: SECURITY & TOTP */}
        {tab === "security" && (
          <div className="admin-stack" style={{ maxWidth: "660px" }}>
            <div className="glass-subcard admin-card" style={{ display: "grid", gap: "10px" }}>
              <h2 style={{ fontSize: "1rem", fontWeight: 800 }}>Pasang / Rotasi Authenticator TOTP (Produksi)</h2>
              <p style={{ fontSize: "0.84rem", color: "#334155", lineHeight: 1.55 }}>
                Pindai QR dengan <strong>Google Authenticator</strong>, <strong>Authy</strong>, atau{" "}
                <strong>Microsoft Authenticator</strong>. Secret baru disimpan terenkripsi di Neon setelah kode 6 digit berhasil diverifikasi.
              </p>

              {!totpSetup ? (
                <div>
                  <button type="button" className="cta-btn" disabled={secBusy} onClick={startTotpRotation}>
                    {secBusy ? "Membuat QR..." : "Buat QR Authenticator Baru"}
                  </button>
                </div>
              ) : (
                <div style={{ display: "grid", gap: "12px" }}>
                  <div style={{ display: "flex", gap: "16px", flexWrap: "wrap", alignItems: "center" }}>
                    <img
                      src={totpSetup.qr_data_url}
                      alt="QR Code Authenticator TOTP"
                      width={200}
                      height={200}
                      style={{
                        borderRadius: "12px",
                        background: "#fff",
                        padding: "8px",
                        border: "1px solid #cbd5e1",
                      }}
                    />
                    <div style={{ display: "grid", gap: "6px", flex: "1 1 200px", minWidth: 0 }}>
                      <div style={{ fontSize: "0.8rem", fontWeight: 700, color: "#0f172a" }}>Kunci Manual (Base32)</div>
                      <code
                        style={{
                          padding: "8px 10px",
                          borderRadius: "8px",
                          background: "rgba(15, 23, 42, 0.08)",
                          fontSize: "0.84rem",
                          wordBreak: "break-all",
                          fontWeight: 700,
                        }}
                      >
                        {totpSetup.manual_key}
                      </code>
                      <span style={{ fontSize: "0.78rem", color: "#475569" }}>
                        Akun: {staff.email} &middot; 6 digit &middot; 30 detik &middot; SHA1
                      </span>
                    </div>
                  </div>

                  <div className="admin-action-row">
                    <input
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="6 digit kode dari HP"
                      className="solid-input"
                      style={{ maxWidth: "220px" }}
                      value={totpConfirmCode}
                      onChange={(e) => setTotpConfirmCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    />
                    <button
                      type="button"
                      className="cta-btn"
                      disabled={secBusy || totpConfirmCode.length !== 6}
                      onClick={confirmTotpRotation}
                    >
                      Aktifkan TOTP Baru
                    </button>
                    <button
                      type="button"
                      className="secondary-btn"
                      disabled={secBusy}
                      onClick={() => {
                        setTotpSetup(null);
                        setTotpConfirmCode("");
                      }}
                    >
                      Batal
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="glass-subcard admin-card" style={{ display: "grid", gap: "10px" }}>
              <h2 style={{ fontSize: "1rem", fontWeight: 800 }}>Ganti Kata Sandi Admin</h2>
              <p style={{ fontSize: "0.84rem", color: "#334155" }}>
                Kata sandi baru minimal 10 karakter dan di-hash dengan Argon2id.
              </p>
              <input
                type="password"
                placeholder="Kata sandi saat ini"
                className="solid-input"
                value={curPassword}
                onChange={(e) => setCurPassword(e.target.value)}
              />
              <input
                type="password"
                placeholder="Kata sandi baru (minimal 10 karakter)"
                className="solid-input"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <div>
                <button
                  type="button"
                  className="cta-btn"
                  disabled={secBusy || !curPassword || newPassword.length < 10}
                  onClick={submitPasswordChange}
                >
                  Simpan Kata Sandi Baru
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
