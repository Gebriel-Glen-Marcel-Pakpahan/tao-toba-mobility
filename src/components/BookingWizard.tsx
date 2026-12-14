"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { compressImageFile, formatFileSize } from "@/lib/client-compress";
import { QrisSampleCard } from "@/components/QrisSampleCard";
import { fetchWithCustomerAuth, saveCustomerSession } from "@/lib/client-auth";
import {
  extractApiErrors,
  normalizePhoneId,
  validateLoginInput,
  validateRegisterInput,
  validateRenterInput,
  type FieldErrors,
} from "@/lib/validation";

export interface CatalogVehicle {
  id: string;
  type: "MOTOR" | "MPV";
  name: string;
  seats: number;
  engine_cc: number | null;
  transmission: string | null;
  partner_name: string;
  photos: string[];
  available: boolean;
  daily_rate_idr: number;
  driver_daily_idr: number;
  deposit_idr: number;
}

interface QuoteData {
  quote_token: string;
  expires_at: string;
  rental_days: number;
  max_rental_days?: number;
  post_return_maintenance_days?: number;
  extra_days_breakdown?: {
    base_days: number;
    base_amount_idr: number;
    extra_days_over_2: number;
    extra_amount_over_2_idr: number;
    per_day_idr: number;
  };
  lines: Array<{ code: string; label: string; unit_idr: number; qty: number; amount_idr: number }>;
  discount: { type: string; percent: number | null; base_idr: number; amount_idr: number } | null;
  total_idr: number;
  deposit_idr: number;
  payable_idr: number;
}

const PICKUP_HOURS_24 = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`);

const PICKUP_POINTS = [
  "Pelabuhan Ajibata, Parapat",
  "Pelabuhan Tigaraja, Parapat",
  "Dermaga Tomok, Samosir",
  "Tuktuk Siadong, Samosir",
  "Pangururan, Samosir",
  "Balige, Toba",
];

function idr(n: number): string {
  return `Rp${Math.trunc(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

export function BookingWizard(props: {
  vehicle: CatalogVehicle;
  startDate: string;
  endDate: string;
  pickupTime: string;
  scheme: "LEPAS_KUNCI" | "DENGAN_SOPIR";
  onDateChange?: (nextStart: string, nextEnd: string, nextTime: string) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  // Editable rental dates & duration (1 - 5 days) right inside Step 1
  const [wizStartDate, setWizStartDate] = useState(props.startDate);
  const [wizEndDate, setWizEndDate] = useState(props.endDate);
  const [wizPickupTime, setWizPickupTime] = useState(props.pickupTime);

  const wizDays = Math.max(
    1,
    Math.min(
      5,
      Math.round((Date.parse(`${wizEndDate}T00:00:00Z`) - Date.parse(`${wizStartDate}T00:00:00Z`)) / 86_400_000) || 1
    )
  );

  function addDaysIso(ymd: string, days: number): string {
    const ms = Date.parse(`${ymd}T00:00:00Z`) + days * 86_400_000;
    return new Date(ms).toISOString().slice(0, 10);
  }

  function selectDurationDays(days: number) {
    const clamped = Math.max(1, Math.min(5, days));
    const nextEnd = addDaysIso(wizStartDate, clamped);
    setWizEndDate(nextEnd);
    props.onDateChange?.(wizStartDate, nextEnd, wizPickupTime);
  }

  function handleWizStartChange(nextStart: string) {
    if (!nextStart) return;
    setWizStartDate(nextStart);
    const nextEnd = addDaysIso(nextStart, wizDays);
    setWizEndDate(nextEnd);
    props.onDateChange?.(nextStart, nextEnd, wizPickupTime);
  }

  function handleWizEndChange(nextEnd: string) {
    if (!nextEnd) return;
    const diff = Math.round((Date.parse(`${nextEnd}T00:00:00Z`) - Date.parse(`${wizStartDate}T00:00:00Z`)) / 86_400_000);
    const clamped = Math.max(1, Math.min(5, Number.isFinite(diff) ? diff : 1));
    const safeEnd = addDaysIso(wizStartDate, clamped);
    setWizEndDate(safeEnd);
    props.onDateChange?.(wizStartDate, safeEnd, wizPickupTime);
  }

  function handleWizTimeChange(nextTime: string) {
    if (!nextTime) return;
    setWizPickupTime(nextTime);
    props.onDateChange?.(wizStartDate, wizEndDate, nextTime);
  }

  // Step 1: Quote
  const [quote, setQuote] = useState<QuoteData | null>(null);
  const [promoCode, setPromoCode] = useState("");

  // Step 2: Auth & Renter
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [loggedInEmail, setLoggedInEmail] = useState<string | null>(null);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [nik, setNik] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [pickupPoint, setPickupPoint] = useState(PICKUP_POINTS[0]!);

  // Step 3: Consents, Draft & Identity Documents (KTP & SIM first before payment)
  const [referralCode, setReferralCode] = useState("");
  const [consentTerms, setConsentTerms] = useState(false);
  const [consentPrivacy, setConsentPrivacy] = useState(false);
  const [bookingId, setBookingId] = useState<string | null>(null);
  const [bookingCode, setBookingCode] = useState<string | null>(null);
  const [ktpFile, setKtpFile] = useState<File | null>(null);
  const [ktpStats, setKtpStats] = useState<string | null>(null);
  const [simFile, setSimFile] = useState<File | null>(null);
  const [simStats, setSimStats] = useState<string | null>(null);
  const [simExpiry, setSimExpiry] = useState("2029-12-31");
  const [ktpUploaded, setKtpUploaded] = useState(false);
  const [simUploaded, setSimUploaded] = useState(false);

  // Step 4: Payment Option (Full vs DP 50%) & QRIS Transfer Proof
  const [paymentOption, setPaymentOption] = useState<"FULL" | "DP_50">("FULL");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofStats, setProofStats] = useState<string | null>(null);
  const [proofUploaded, setProofUploaded] = useState(false);

  const needsSim = props.scheme === "LEPAS_KUNCI";
  const expectedSimClass = props.vehicle.type === "MOTOR" ? "C" : "A";

  const dpAmountIdr = quote ? Math.ceil(quote.total_idr * 0.5) : 0;
  const remainingAtHandoverIdr = quote ? quote.payable_idr - dpAmountIdr : 0;
  const payableNowIdr = quote
    ? paymentOption === "DP_50"
      ? dpAmountIdr
      : quote.payable_idr
    : 0;

  useEffect(() => {
    try {
      const token = localStorage.getItem("ttm_customer_token");
      const raw = localStorage.getItem("ttm_customer_info");
      if (token && raw) {
        const c = JSON.parse(raw) as { email?: string; full_name?: string; phone?: string };
        setAccessToken(token);
        if (c.email) {
          setLoggedInEmail(c.email);
          setEmail(c.email);
        }
        if (c.full_name) setFullName(c.full_name);
        if (c.phone) setPhone(c.phone);
      }
    } catch {
      // ignore invalid storage
    }
  }, []);

  function clearField(name: string) {
    if (fieldErrors[name]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }
  }

  async function handleFetchQuote() {
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      const res = await fetch("/api/v1/quotes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vehicle_id: props.vehicle.id,
          scheme: props.scheme,
          start_date: wizStartDate,
          end_date: wizEndDate,
          pickup_time: wizPickupTime,
          ...(promoCode.trim() ? { promo_code: promoCode.trim().toUpperCase() } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        const parsed = extractApiErrors(json, "Gagal menghitung biaya sewa.");
        setFieldErrors(parsed.fieldErrors);
        setError(parsed.summary);
        return;
      }
      setQuote(json.data);
      setStep(2);
    } catch {
      setError("Koneksi terputus saat menghitung tarif. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAuthNext() {
    setError(null);
    setFieldErrors({});

    const renterErrs = validateRenterInput({
      full_name: fullName,
      phone,
      nik,
      birth_date: birthDate,
    });

    if (accessToken && loggedInEmail) {
      if (Object.keys(renterErrs).length > 0) {
        setFieldErrors(renterErrs);
        setError("Peringatan: Lengkapi data penyewa yang ditandai merah.");
        return;
      }
      setStep(3);
      return;
    }

    const authErrs =
      authMode === "login"
        ? validateLoginInput({ email, password })
        : validateRegisterInput({
            email,
            password,
            confirmPassword,
            full_name: fullName,
            phone,
            birth_date: birthDate,
          });

    const combined = { ...renterErrs, ...authErrs };
    if (Object.keys(combined).length > 0) {
      setFieldErrors(combined);
      setError("Peringatan: Periksa kembali isian akun & data penyewa yang ditandai merah.");
      return;
    }

    setBusy(true);
    try {
      const normalizedPhone = normalizePhoneId(phone);
      const endpoint = authMode === "login" ? "/api/v1/auth/login" : "/api/v1/auth/register";
      const payload =
        authMode === "login"
          ? { email: email.trim(), password }
          : {
              email: email.trim(),
              password,
              full_name: fullName.trim(),
              phone: normalizedPhone,
              birth_date: birthDate,
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        const parsed = extractApiErrors(json, "Autentikasi gagal. Periksa email dan kata sandi.");
        setFieldErrors(parsed.fieldErrors);
        setError(parsed.summary);
        return;
      }

      if (json.data?.account_type === "STAFF") {
        setError(
          "Email ini terdaftar sebagai akun admin. Gunakan tombol Masuk di kanan atas untuk ke dashboard admin, atau gunakan email pelanggan untuk memesan."
        );
        return;
      }

      if (authMode === "register" && json.data?.verification_token_dev) {
        await fetch("/api/v1/auth/verify-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: json.data.verification_token_dev }),
        });
      }

      const token = json.data.access_token as string;
      const refreshToken = (json.data.refresh_token as string | undefined) ?? null;
      const customerInfo = json.data.customer ?? {
        email: email.trim(),
        full_name: fullName.trim(),
        phone: normalizedPhone,
      };
      setAccessToken(token);
      setLoggedInEmail(customerInfo.email);
      saveCustomerSession({
        accessToken: token,
        refreshToken,
        customer: customerInfo,
      });
      setStep(3);
    } catch {
      setError("Koneksi terputus. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  async function onPickImage(
    rawFile: File | null,
    setter: (f: File | null) => void,
    statSetter: (s: string | null) => void
  ) {
    setError(null);
    if (!rawFile) {
      setter(null);
      statSetter(null);
      return;
    }
    if (!["image/jpeg", "image/png"].includes(rawFile.type)) {
      setter(null);
      statSetter(null);
      setError("Peringatan: Hanya berkas gambar JPEG atau PNG yang diizinkan.");
      return;
    }
    try {
      const res = await compressImageFile(rawFile);
      setter(res.file);
      statSetter(
        res.compressedBytes < res.originalBytes
          ? `Dikompres otomatis: ${formatFileSize(res.originalBytes)} → ${formatFileSize(res.compressedBytes)}`
          : `Ukuran optimal: ${formatFileSize(res.compressedBytes)}`
      );
    } catch (e) {
      setter(null);
      statSetter(null);
      setError(e instanceof Error ? e.message : "Gagal memproses gambar.");
    }
  }

  // Step 3: Create Draft Booking (if not created yet) AND upload KTP & SIM first before showing Payment QRIS
  async function handleStep3SaveIdentityDocs() {
    if (!quote) return;
    if (!consentTerms || !consentPrivacy) {
      setError("Peringatan: Centang syarat sewa dan persetujuan data pribadi terlebih dahulu.");
      return;
    }
    if (!ktpUploaded && !ktpFile) {
      setError("Peringatan: Unggah foto KTP (JPEG/PNG) terlebih dahulu sebelum lanjut ke pembayaran.");
      return;
    }
    if (needsSim && !simUploaded && !simFile) {
      setError(`Peringatan: Unggah foto SIM ${expectedSimClass} terlebih dahulu untuk sewa lepas kunci.`);
      return;
    }
    if (needsSim && (!simExpiry || simExpiry <= wizEndDate)) {
      setError("Peringatan: Masa berlaku SIM harus melampaui tanggal kembali.");
      return;
    }

    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      let currentBookingId = bookingId;
      let currentBookingCode = bookingCode;

      if (!currentBookingId) {
        const res = await fetchWithCustomerAuth("/api/v1/bookings", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": crypto.randomUUID(),
          },
          body: JSON.stringify({
            quote_token: quote.quote_token,
            pickup_point: pickupPoint,
            renter: {
              full_name: fullName.trim(),
              phone: normalizePhoneId(phone),
              nik: nik.trim(),
              birth_date: birthDate,
            },
            consents: [
              { purpose: "TERMS", policy_version: "2026-12-01", granted: true },
              { purpose: "IDENTITY_VERIFICATION", policy_version: "2026-12-01", granted: true },
            ],
            ...(referralCode.trim() ? { referral_code: referralCode.trim().toUpperCase() } : {}),
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          const parsed = extractApiErrors(json, "Gagal membuat draf pesanan.");
          setFieldErrors(parsed.fieldErrors);
          setError(parsed.summary);
          return;
        }
        currentBookingId = json.data.id as string;
        currentBookingCode = json.data.code as string;
        setBookingId(currentBookingId);
        setBookingCode(currentBookingCode);
        try {
          localStorage.setItem(
            "ttm_last_booking",
            JSON.stringify({
              id: currentBookingId,
              code: currentBookingCode,
              contact: loggedInEmail || email.trim() || normalizePhoneId(phone),
            })
          );
        } catch {
          // ignore storage quota
        }
      }

      if (!ktpUploaded && ktpFile) {
        const fd = new FormData();
        fd.append("doc_type", "KTP");
        fd.append("nik", nik.trim());
        fd.append("file", ktpFile);
        const r = await fetchWithCustomerAuth(`/api/v1/bookings/${currentBookingId}/documents`, {
          method: "POST",
          body: fd,
        });
        const j = await r.json();
        if (!r.ok) {
          const parsed = extractApiErrors(j, "Unggah KTP gagal.");
          setError(parsed.summary);
          return;
        }
        setKtpUploaded(true);
      }

      if (needsSim && !simUploaded && simFile) {
        const fd = new FormData();
        fd.append("doc_type", "SIM");
        fd.append("sim_class", expectedSimClass);
        fd.append("sim_expiry", simExpiry);
        fd.append("file", simFile);
        const r = await fetchWithCustomerAuth(`/api/v1/bookings/${currentBookingId}/documents`, {
          method: "POST",
          body: fd,
        });
        const j = await r.json();
        if (!r.ok) {
          const parsed = extractApiErrors(j, "Unggah SIM gagal.");
          setError(parsed.summary);
          return;
        }
        setSimUploaded(true);
      }

      setStep(4);
    } catch {
      setError("Koneksi terputus saat menyimpan dokumen. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  // Step 4: Upload QRIS payment proof
  async function handleStep4UploadPaymentProof() {
    if (!bookingId) return;
    if (!proofUploaded && !proofFile) {
      setError("Peringatan: Unggah bukti transfer pembayaran QRIS (JPEG/PNG) terlebih dahulu.");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      if (!proofUploaded && proofFile) {
        const fd = new FormData();
        fd.append("doc_type", "BUKTI_TRANSFER");
        fd.append("file", proofFile);
        const r = await fetchWithCustomerAuth(`/api/v1/bookings/${bookingId}/documents`, {
          method: "POST",
          body: fd,
        });
        const j = await r.json();
        if (!r.ok) {
          const parsed = extractApiErrors(j, "Unggah bukti transfer QRIS gagal.");
          setError(parsed.summary);
          return;
        }
        setProofUploaded(true);
      }
      setStep(5);
    } catch {
      setError("Bukti pembayaran belum tersimpan karena jaringan terputus. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitBooking() {
    if (!bookingId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetchWithCustomerAuth(`/api/v1/bookings/${bookingId}/submit`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: "{}",
      });
      const json = await res.json();
      if (!res.ok) {
        const parsed = extractApiErrors(json, "Gagal mengirim pesanan.");
        setError(parsed.summary);
        return;
      }
      try {
        localStorage.setItem(
          "ttm_last_booking",
          JSON.stringify({
            id: bookingId,
            code: bookingCode,
            contact: loggedInEmail || email.trim() || normalizePhoneId(phone),
          })
        );
      } catch {
        // ignore storage quota
      }
      router.push(`/pesanan/${bookingId}`);
    } catch {
      setError("Koneksi terputus saat mengirim pesanan.");
    } finally {
      setBusy(false);
    }
  }

  const modalContent = (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="wizard-title">
      <div className="glass-panel-light modal-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
          <div>
            <h2 id="wizard-title" style={{ fontSize: "1.18rem", fontWeight: 800 }}>
              Pemesanan {props.vehicle.name}
            </h2>
            <p style={{ fontSize: "0.8rem", color: "#334155" }}>
              Langkah {step} dari 5 &middot; Ambil {wizStartDate} ({wizPickupTime} WIB) s.d. Kembali {wizEndDate} ({wizPickupTime} WIB) &middot; <strong>{wizDays} Hari</strong>
            </p>
          </div>
          <button type="button" className="secondary-btn" onClick={props.onClose} aria-label="Tutup">
            Tutup
          </button>
        </div>

        <div className="step-bar" aria-hidden="true">
          {[1, 2, 3, 4, 5].map((n) => (
            <div key={n} className={`step-dot ${n <= step ? "done" : ""}`} />
          ))}
        </div>

        {error && (
          <div className="error-box" role="alert" style={{ marginBottom: "14px", display: "grid", gap: "8px" }}>
            <div>⚠ {error}</div>
            {step === 2 && authMode === "login" && error.toLowerCase().includes("belum terdaftar") && (
              <button
                type="button"
                className="cta-btn"
                style={{ minHeight: "36px", fontSize: "0.8rem", width: "fit-content" }}
                onClick={() => {
                  setAuthMode("register");
                  setError(null);
                  setFieldErrors({});
                }}
              >
                Daftar Akun Baru dengan Email Ini →
              </button>
            )}
          </div>
        )}

        {step === 1 && (
          <div style={{ display: "grid", gap: "12px" }}>
            <div className="info-box" style={{ display: "grid", gap: "4px" }}>
              <div>
                <strong>{props.vehicle.name}</strong> ({props.scheme === "DENGAN_SOPIR" ? "Dengan Sopir" : "Lepas Kunci"})
              </div>
              <div>
                Tarif sewa: <strong>{idr(props.vehicle.daily_rate_idr)}/hari</strong> (Bebas pilih 1 s.d. 5 hari)
                {props.scheme === "DENGAN_SOPIR" && <> + Sopir <strong>{idr(props.vehicle.driver_daily_idr)}/hari</strong></>}
              </div>
              <div>
                Estimasi sewa {wizDays} hari:{" "}
                <strong>
                  {idr(
                    (props.vehicle.daily_rate_idr +
                      (props.scheme === "DENGAN_SOPIR" && props.vehicle.type === "MPV"
                        ? props.vehicle.driver_daily_idr
                        : 0)) *
                      wizDays
                  )}
                </strong>{" "}
                + Deposit refundable <strong>{idr(props.vehicle.deposit_idr)}</strong> (dikembalikan 100% selesai sewa).
              </div>
            </div>

            {/* Direct 1 to 5 Days Duration Selector */}
            <div className="field-group">
              <label className="field-label-dark">Pilih Durasi Sewa (1 Hari – 5 Hari)</label>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: "6px" }}>
                {[1, 2, 3, 4, 5].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => selectDurationDays(d)}
                    className={`duration-pill ${wizDays === d ? "active" : ""}`}
                    style={{ minHeight: "38px", fontSize: "0.82rem" }}
                  >
                    {d} Hari
                  </button>
                ))}
              </div>
            </div>

            <div className="form-two-col">
              <div className="field-group">
                <label htmlFor="wiz-start" className="field-label-dark">Tanggal Pinjam</label>
                <input
                  id="wiz-start"
                  type="date"
                  min={new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10)}
                  className="solid-input"
                  value={wizStartDate}
                  onChange={(e) => handleWizStartChange(e.target.value)}
                />
              </div>
              <div className="field-group">
                <label htmlFor="wiz-end" className="field-label-dark">Tanggal Kembali ({wizDays} Hari)</label>
                <input
                  id="wiz-end"
                  type="date"
                  min={addDaysIso(wizStartDate, 1)}
                  max={addDaysIso(wizStartDate, 5)}
                  className="solid-input"
                  value={wizEndDate}
                  onChange={(e) => handleWizEndChange(e.target.value)}
                />
              </div>
            </div>

            <div className="field-group">
              <label htmlFor="wiz-time" className="field-label-dark">Jam Ambil &amp; Kembali (Bebas 24 Jam WIB)</label>
              <select
                id="wiz-time"
                className="solid-input"
                value={wizPickupTime}
                onChange={(e) => handleWizTimeChange(e.target.value)}
              >
                {PICKUP_HOURS_24.map((t) => (
                  <option key={t} value={t}>{t} WIB (Kembali {t} WIB)</option>
                ))}
              </select>
            </div>

            <div className="field-group">
              <label htmlFor="promo-code" className="field-label-dark">
                Kode Promo (opsional)
              </label>
              <input
                id="promo-code"
                className="solid-input"
                value={promoCode}
                onChange={(e) => setPromoCode(e.target.value)}
                placeholder="Kosongkan bila tidak ada"
              />
            </div>

            <button type="button" className="cta-btn" disabled={busy} onClick={handleFetchQuote}>
              {busy ? "Menghitung..." : `Hitung Total (${wizDays} Hari) & Lanjut ke Data Penyewa →`}
            </button>
          </div>
        )}

        {step === 2 && quote && (
          <div style={{ display: "grid", gap: "11px" }}>
            <div className="info-box">
              {quote.lines.map((l) => (
                <div key={l.code} style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>{l.label}</span>
                  <strong>{idr(l.amount_idr)}</strong>
                </div>
              ))}
              {quote.extra_days_breakdown && quote.extra_days_breakdown.extra_days_over_2 > 0 && (
                <div style={{ fontSize: "0.8rem", color: "#0369a1", marginTop: "4px" }}>
                  Rincian &gt; 2 hari: dasar {quote.extra_days_breakdown.base_days} hari ({idr(quote.extra_days_breakdown.base_amount_idr)}) + tambahan{" "}
                  <strong>{quote.extra_days_breakdown.extra_days_over_2} hari (+{idr(quote.extra_days_breakdown.extra_amount_over_2_idr)})</strong> &middot; batas maks. {quote.max_rental_days ?? 5} hari.
                </div>
              )}
              {quote.discount && (
                <div style={{ display: "flex", justifyContent: "space-between", color: "#0f766e" }}>
                  <span>Diskon ({quote.discount.type})</span>
                  <strong>-{idr(quote.discount.amount_idr)}</strong>
                </div>
              )}
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: "4px" }}>
                <span>Deposit Jaminan (Refundable / Dikembalikan)</span>
                <strong>{idr(quote.deposit_idr)}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: "6px", borderTop: "1px solid rgba(15,118,110,0.25)", paddingTop: "6px" }}>
                <span>Total Sewa + Deposit</span>
                <strong>{idr(quote.payable_idr)}</strong>
              </div>
            </div>

            {loggedInEmail ? (
              <div className="info-box" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                <span>Masuk sebagai <strong>{loggedInEmail}</strong></span>
                <button
                  type="button"
                  className="secondary-btn"
                  style={{ minHeight: "34px", padding: "0 12px", fontSize: "0.78rem" }}
                  onClick={() => {
                    setAccessToken(null);
                    setLoggedInEmail(null);
                  }}
                >
                  Ganti Akun
                </button>
              </div>
            ) : (
              <>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                  <button
                    type="button"
                    className={authMode === "login" ? "cta-btn" : "secondary-btn"}
                    onClick={() => {
                      setAuthMode("login");
                      setError(null);
                      setFieldErrors({});
                    }}
                  >
                    Sudah Punya Akun (Masuk)
                  </button>
                  <button
                    type="button"
                    className={authMode === "register" ? "cta-btn" : "secondary-btn"}
                    onClick={() => {
                      setAuthMode("register");
                      setError(null);
                      setFieldErrors({});
                    }}
                  >
                    Daftar Akun Baru
                  </button>
                </div>

                <div className="field-group">
                  <label htmlFor="w-email" className="field-label-dark">Email</label>
                  <input
                    id="w-email"
                    type="email"
                    placeholder="wisatawan@example.com"
                    className={`solid-input ${fieldErrors.email ? "input-error" : ""}`}
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      clearField("email");
                    }}
                  />
                  {fieldErrors.email && <span className="field-error">⚠ {fieldErrors.email}</span>}
                </div>

                <div className={authMode === "register" ? "form-two-col" : undefined}>
                  <div className="field-group">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <label htmlFor="w-pass" className="field-label-dark">
                        Kata Sandi {authMode === "register" ? "(min. 10 karakter)" : ""}
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        style={{
                          background: "none",
                          border: "none",
                          color: "#0e8fa6",
                          fontSize: "0.74rem",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {showPassword ? "Sembunyikan" : "Lihat Sandi"}
                      </button>
                    </div>
                    <input
                      id="w-pass"
                      type={showPassword ? "text" : "password"}
                      placeholder="Masukkan kata sandi"
                      className={`solid-input ${fieldErrors.password ? "input-error" : ""}`}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        clearField("password");
                      }}
                    />
                    {fieldErrors.password && <span className="field-error">⚠ {fieldErrors.password}</span>}
                  </div>

                  {authMode === "register" && (
                    <div className="field-group">
                      <label htmlFor="w-pass-confirm" className="field-label-dark">
                        Ulangi Kata Sandi (Verifikasi)
                      </label>
                      <input
                        id="w-pass-confirm"
                        type={showPassword ? "text" : "password"}
                        placeholder="Ketik ulang kata sandi"
                        className={`solid-input ${fieldErrors.confirmPassword ? "input-error" : ""}`}
                        value={confirmPassword}
                        onChange={(e) => {
                          setConfirmPassword(e.target.value);
                          clearField("confirmPassword");
                        }}
                      />
                      {fieldErrors.confirmPassword && (
                        <span className="field-error">⚠ {fieldErrors.confirmPassword}</span>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}

            <div className="field-group">
              <label htmlFor="w-name" className="field-label-dark">Nama Lengkap sesuai KTP</label>
              <input
                id="w-name"
                placeholder="Contoh: Budi Santoso"
                className={`solid-input ${fieldErrors.full_name ? "input-error" : ""}`}
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  clearField("full_name");
                }}
              />
              {fieldErrors.full_name && <span className="field-error">⚠ {fieldErrors.full_name}</span>}
            </div>

            <div className="form-two-col">
              <div className="field-group">
                <label htmlFor="w-nik" className="field-label-dark">NIK (16 digit)</label>
                <input
                  id="w-nik"
                  inputMode="numeric"
                  maxLength={16}
                  placeholder="1206010101940001"
                  className={`solid-input ${fieldErrors.nik ? "input-error" : ""}`}
                  value={nik}
                  onChange={(e) => {
                    setNik(e.target.value.replace(/\D/g, "").slice(0, 16));
                    clearField("nik");
                  }}
                />
                {fieldErrors.nik && <span className="field-error">⚠ {fieldErrors.nik}</span>}
              </div>
              <div className="field-group">
                <label htmlFor="w-phone" className="field-label-dark">WhatsApp (08... / +628...)</label>
                <input
                  id="w-phone"
                  type="tel"
                  placeholder="081234567890"
                  className={`solid-input ${fieldErrors.phone ? "input-error" : ""}`}
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    clearField("phone");
                  }}
                />
                {fieldErrors.phone && <span className="field-error">⚠ {fieldErrors.phone}</span>}
              </div>
            </div>

            <div className="form-two-col">
              <div className="field-group">
                <label htmlFor="w-dob" className="field-label-dark">Tanggal Lahir (&gt;= 18 thn)</label>
                <input
                  id="w-dob"
                  type="date"
                  className={`solid-input ${fieldErrors.birth_date ? "input-error" : ""}`}
                  value={birthDate}
                  onChange={(e) => {
                    setBirthDate(e.target.value);
                    clearField("birth_date");
                  }}
                />
                {fieldErrors.birth_date && <span className="field-error">⚠ {fieldErrors.birth_date}</span>}
              </div>
              <div className="field-group">
                <label htmlFor="w-point" className="field-label-dark">Titik Temu Serah Terima</label>
                <select id="w-point" className="solid-input" value={pickupPoint} onChange={(e) => setPickupPoint(e.target.value)}>
                  {PICKUP_POINTS.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>
            </div>

            <button type="button" className="cta-btn" disabled={busy} onClick={handleAuthNext}>
              {busy ? "Memproses..." : "Lanjut ke Unggah KTP/SIM"}
            </button>
          </div>
        )}

        {step === 3 && (
          <div style={{ display: "grid", gap: "12px" }}>
            <div className="info-box" style={{ fontSize: "0.84rem" }}>
              <strong>Langkah 3: Unggah Dokumen Identitas Terlebih Dahulu</strong>
              <div style={{ marginTop: "3px" }}>
                Unggah foto KTP {needsSim ? `dan SIM ${expectedSimClass}` : ""} Anda sebelum melanjutkan ke halaman pembayaran QRIS.
              </div>
            </div>

            <div className="field-group">
              <label htmlFor="f-ktp" className="field-label-dark">
                1. Foto KTP {ktpUploaded ? "(Terunggah ✓)" : "(Wajib — JPEG/PNG)"}
              </label>
              <input
                id="f-ktp"
                type="file"
                accept="image/jpeg,image/png"
                className="solid-input"
                onChange={(e) => void onPickImage(e.target.files?.[0] ?? null, setKtpFile, setKtpStats)}
              />
              {ktpStats && <span className="compress-badge">✓ {ktpStats}</span>}
            </div>

            {needsSim && (
              <div className="form-two-col">
                <div className="field-group">
                  <label htmlFor="f-sim" className="field-label-dark">
                    2. Foto SIM {expectedSimClass} {simUploaded ? "(Terunggah ✓)" : "(Wajib Lepas Kunci)"}
                  </label>
                  <input
                    id="f-sim"
                    type="file"
                    accept="image/jpeg,image/png"
                    className="solid-input"
                    onChange={(e) => void onPickImage(e.target.files?.[0] ?? null, setSimFile, setSimStats)}
                  />
                  {simStats && <span className="compress-badge">✓ {simStats}</span>}
                </div>
                <div className="field-group">
                  <label htmlFor="f-sim-exp" className="field-label-dark">Masa Berlaku SIM</label>
                  <input
                    id="f-sim-exp"
                    type="date"
                    className="solid-input"
                    value={simExpiry}
                    onChange={(e) => setSimExpiry(e.target.value)}
                  />
                </div>
              </div>
            )}

            <div className="field-group">
              <label htmlFor="w-ref" className="field-label-dark">Kode Referral Penginapan/Pemandu (opsional, contoh: TUKTUK01)</label>
              <input
                id="w-ref"
                className="solid-input"
                value={referralCode}
                onChange={(e) => setReferralCode(e.target.value)}
                placeholder="Kosongkan bila tidak ada"
              />
            </div>

            <label style={{ display: "flex", gap: "10px", alignItems: "flex-start", fontSize: "0.86rem" }}>
              <input
                type="checkbox"
                checked={consentTerms}
                onChange={(e) => setConsentTerms(e.target.checked)}
                style={{ width: "20px", height: "20px", marginTop: "2px", flexShrink: 0 }}
              />
              <span>
                Saya menyetujui{" "}
                <Link href="/syarat-kebijakan" target="_blank" style={{ color: "#0e8fa6", textDecoration: "underline" }}>
                  Syarat Sewa (BR-13 s.d. BR-18)
                </Link>{" "}
                termasuk kebijakan pembatalan, deposit refundable, dan BBM ditanggung penyewa.
              </span>
            </label>

            <label style={{ display: "flex", gap: "10px", alignItems: "flex-start", fontSize: "0.86rem" }}>
              <input
                type="checkbox"
                checked={consentPrivacy}
                onChange={(e) => setConsentPrivacy(e.target.checked)}
                style={{ width: "20px", height: "20px", marginTop: "2px", flexShrink: 0 }}
              />
              <span>
                Saya menyetujui pemrosesan foto KTP/SIM terkompresi &amp; terenkripsi sesuai UU No. 27 Tahun 2022. KTP/SIM asli tidak ditahan.
              </span>
            </label>

            <button
              type="button"
              className="cta-btn"
              disabled={busy || !consentTerms || !consentPrivacy}
              onClick={handleStep3SaveIdentityDocs}
            >
              {busy ? "Mengunggah dokumen terenkripsi..." : "Simpan Dokumen & Lanjut ke Pembayaran QRIS →"}
            </button>
          </div>
        )}

        {step === 4 && quote && bookingCode && (
          <div style={{ display: "grid", gap: "12px" }}>
            {/* Payment Option Selector: Full vs DP 50% */}
            <div className="field-group">
              <label className="field-label-dark">Pilih Skema Pembayaran QRIS</label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                <button
                  type="button"
                  onClick={() => setPaymentOption("FULL")}
                  style={{
                    padding: "10px",
                    borderRadius: "14px",
                    border: paymentOption === "FULL" ? "2px solid #007aff" : "1px solid rgba(15,23,42,0.12)",
                    background: paymentOption === "FULL" ? "rgba(0, 122, 255, 0.08)" : "rgba(255,255,255,0.85)",
                    textAlign: "left",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ fontSize: "0.78rem", fontWeight: 800, color: "#0f172a" }}>
                    Bayar Lunas + Deposit
                  </div>
                  <div style={{ fontSize: "0.95rem", fontWeight: 900, color: "#0062d6", marginTop: "2px" }}>
                    {idr(quote.payable_idr)}
                  </div>
                  <div style={{ fontSize: "0.68rem", color: "#475569" }}>
                    Sewa {idr(quote.total_idr)} + Dep {idr(quote.deposit_idr)}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentOption("DP_50")}
                  style={{
                    padding: "10px",
                    borderRadius: "14px",
                    border: paymentOption === "DP_50" ? "2px solid #007aff" : "1px solid rgba(15,23,42,0.12)",
                    background: paymentOption === "DP_50" ? "rgba(0, 122, 255, 0.08)" : "rgba(255,255,255,0.85)",
                    textAlign: "left",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ fontSize: "0.78rem", fontWeight: 800, color: "#0f172a" }}>
                    Bayar DP 50% Sewa
                  </div>
                  <div style={{ fontSize: "0.95rem", fontWeight: 900, color: "#0062d6", marginTop: "2px" }}>
                    {idr(dpAmountIdr)}
                  </div>
                  <div style={{ fontSize: "0.68rem", color: "#475569" }}>
                    Sisa {idr(remainingAtHandoverIdr)} saat ambil unit
                  </div>
                </button>
              </div>
            </div>

            <QrisSampleCard
              bookingCode={bookingCode}
              payableIdr={payableNowIdr}
              rentalIdr={paymentOption === "DP_50" ? dpAmountIdr : quote.total_idr}
              depositIdr={paymentOption === "DP_50" ? 0 : quote.deposit_idr}
            />

            <div className="field-group">
              <label htmlFor="f-proof" className="field-label-dark">
                Unggah Bukti Transfer QRIS ({idr(payableNowIdr)}) {proofUploaded ? "(Terunggah ✓)" : "(Wajib)"}
              </label>
              <input
                id="f-proof"
                type="file"
                accept="image/jpeg,image/png"
                className="solid-input"
                onChange={(e) => void onPickImage(e.target.files?.[0] ?? null, setProofFile, setProofStats)}
              />
              {proofStats && <span className="compress-badge">✓ {proofStats}</span>}
            </div>

            <button type="button" className="cta-btn" disabled={busy} onClick={handleStep4UploadPaymentProof}>
              {busy ? "Mengunggah bukti pembayaran..." : "Unggah Bukti Bayar & Lanjut Konfirmasi →"}
            </button>
          </div>
        )}

        {step === 5 && quote && (
          <div style={{ display: "grid", gap: "12px" }}>
            <div className="info-box">
              <strong>Dokumen Identitas &amp; Bukti Pembayaran QRIS Siap Dikirim</strong>
              <p style={{ marginTop: "6px" }}>
                Kode Unik Pesanan: <strong>{bookingCode}</strong> &middot; Skema Bayar:{" "}
                <strong>{paymentOption === "DP_50" ? `DP 50% (${idr(payableNowIdr)})` : `Lunas + Deposit (${idr(payableNowIdr)})`}</strong>.
              </p>
              <p style={{ marginTop: "6px" }}>
                Setelah Anda menekan tombol di bawah, pesanan otomatis terkunci untuk Anda dan halaman akan langsung membuka <strong>Bukti &amp; Detail Pesanan Saya</strong>.
              </p>
            </div>
            <button type="button" className="cta-btn" disabled={busy} onClick={handleSubmitBooking}>
              {busy ? "Mengirim permintaan pesanan..." : "Kirim Permintaan Pesanan Sekarang"}
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modalContent, document.body) : null;
}
