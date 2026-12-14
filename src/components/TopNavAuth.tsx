"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  extractApiErrors,
  normalizePhoneId,
  validateLoginInput,
  validateRegisterInput,
  type FieldErrors,
} from "@/lib/validation";

interface SessionState {
  kind: "CUSTOMER" | "STAFF";
  name: string;
  email: string;
  role?: string;
}

function readStoredSession(): SessionState | null {
  try {
    const staffToken = localStorage.getItem("ttm_staff_token");
    const staffRaw = localStorage.getItem("ttm_staff_info");
    if (staffToken && staffRaw) {
      const s = JSON.parse(staffRaw) as { full_name?: string; email?: string; role?: string };
      if (s.email) {
        return { kind: "STAFF", name: s.full_name ?? s.email, email: s.email, role: s.role };
      }
    }
    const custToken = localStorage.getItem("ttm_customer_token");
    const custRaw = localStorage.getItem("ttm_customer_info");
    if (custToken && custRaw) {
      const c = JSON.parse(custRaw) as { full_name?: string; email?: string };
      if (c.email) {
        return { kind: "CUSTOMER", name: c.full_name ?? c.email, email: c.email };
      }
    }
  } catch {
    // ignore corrupt localStorage
  }
  return null;
}

export function TopNavAuth() {
  const router = useRouter();
  const [session, setSession] = useState<SessionState | null>(null);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [busy, setBusy] = useState(false);
  const [alert, setAlert] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  // Login fields
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [requireTotp, setRequireTotp] = useState(false);
  const [totpCode, setTotpCode] = useState("");
  const [devTotpCode, setDevTotpCode] = useState<string | null>(null);

  // Register fields
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  useEffect(() => {
    const sync = () => setSession(readStoredSession());
    const openModal = () => {
      setMode("login");
      setAlert(null);
      setInfo(null);
      setFieldErrors({});
      setRequireTotp(false);
      setTotpCode("");
      setDevTotpCode(null);
      setOpen(true);
    };
    sync();
    window.addEventListener("ttm-auth-change", sync);
    window.addEventListener("storage", sync);
    window.addEventListener("ttm-open-auth", openModal);
    return () => {
      window.removeEventListener("ttm-auth-change", sync);
      window.removeEventListener("storage", sync);
      window.removeEventListener("ttm-open-auth", openModal);
    };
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

  function switchMode(next: "login" | "register") {
    setMode(next);
    setAlert(null);
    setInfo(null);
    setFieldErrors({});
    setRequireTotp(false);
    setTotpCode("");
    setDevTotpCode(null);
  }

  function handleLogout() {
    localStorage.removeItem("ttm_staff_token");
    localStorage.removeItem("ttm_staff_info");
    localStorage.removeItem("ttm_customer_token");
    localStorage.removeItem("ttm_customer_refresh_token");
    localStorage.removeItem("ttm_customer_info");
    setSession(null);
    window.dispatchEvent(new Event("ttm-auth-change"));
    router.push("/kendaraan");
  }

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAlert(null);
    setInfo(null);

    const errs = validateLoginInput({ email, password, requireTotp, totpCode });
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      setAlert("Peringatan: Periksa kembali data masuk yang ditandai merah.");
      return;
    }

    setBusy(true);
    setFieldErrors({});
    try {
      const res = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
          ...(requireTotp ? { totp_code: totpCode.trim() } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        const parsed = extractApiErrors(json, "Email atau kata sandi salah.");
        setFieldErrors(parsed.fieldErrors);
        setAlert(parsed.summary);
        return;
      }

      const data = json.data;
      if (data.requires_totp) {
        setRequireTotp(true);
        setDevTotpCode(typeof data.dev_totp_code === "string" ? data.dev_totp_code : null);
        setInfo(data.message ?? "Masukkan kode verifikasi authenticator 6 digit angka (TOTP).");
        return;
      }

      if (data.account_type === "STAFF" && data.staff) {
        localStorage.removeItem("ttm_customer_token");
        localStorage.removeItem("ttm_customer_info");
        localStorage.setItem("ttm_staff_token", data.access_token);
        localStorage.setItem("ttm_staff_info", JSON.stringify(data.staff));
        setSession({
          kind: "STAFF",
          name: data.staff.full_name,
          email: data.staff.email,
          role: data.staff.role,
        });
        window.dispatchEvent(new Event("ttm-auth-change"));
        setOpen(false);
        router.push("/admin");
        return;
      }

      if (data.customer) {
        localStorage.removeItem("ttm_staff_token");
        localStorage.removeItem("ttm_staff_info");
        localStorage.setItem("ttm_customer_token", data.access_token);
        if (data.refresh_token) {
          localStorage.setItem("ttm_customer_refresh_token", data.refresh_token);
        }
        localStorage.setItem("ttm_customer_info", JSON.stringify(data.customer));
        setSession({
          kind: "CUSTOMER",
          name: data.customer.full_name,
          email: data.customer.email,
        });
        window.dispatchEvent(new Event("ttm-auth-change"));
        setOpen(false);
      }
    } catch {
      setAlert("Koneksi ke server terputus. Periksa jaringan Anda lalu coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRegisterSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAlert(null);
    setInfo(null);

    const errs = validateRegisterInput({
      email,
      password,
      confirmPassword,
      full_name: fullName,
      phone,
      birth_date: birthDate,
    });
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      setAlert("Peringatan: Data pendaftaran belum valid. Perbaiki kolom yang ditandai merah.");
      return;
    }

    setBusy(true);
    setFieldErrors({});
    try {
      const normalizedPhone = normalizePhoneId(phone);
      const res = await fetch("/api/v1/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
          full_name: fullName.trim(),
          phone: normalizedPhone,
          birth_date: birthDate,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        const parsed = extractApiErrors(json, "Pendaftaran gagal. Periksa kembali isian Anda.");
        setFieldErrors(parsed.fieldErrors);
        setAlert(parsed.summary);
        return;
      }

      const data = json.data;
      if (data?.verification_token_dev) {
        await fetch("/api/v1/auth/verify-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: data.verification_token_dev }),
        });
      }

      const customerInfo = data.customer ?? {
        id: data.customer_id,
        email: data.email,
        full_name: fullName.trim(),
        phone: normalizedPhone,
      };
      localStorage.removeItem("ttm_staff_token");
      localStorage.removeItem("ttm_staff_info");
      localStorage.setItem("ttm_customer_token", data.access_token);
      if (data.refresh_token) {
        localStorage.setItem("ttm_customer_refresh_token", data.refresh_token);
      }
      localStorage.setItem("ttm_customer_info", JSON.stringify(customerInfo));
      setSession({ kind: "CUSTOMER", name: customerInfo.full_name, email: customerInfo.email });
      window.dispatchEvent(new Event("ttm-auth-change"));
      setOpen(false);
    } catch {
      setAlert("Koneksi ke server terputus saat mendaftar. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {!session ? (
        <button
          type="button"
          className="nav-pill nav-pill-primary"
          onClick={() => {
            switchMode("login");
            setOpen(true);
          }}
        >
          Masuk
        </button>
      ) : (
        <>
          {session.kind === "STAFF" ? (
            <Link href="/admin" className="nav-user-badge" title="Buka Dashboard Operasional">
              <span>{session.name.split(" ")[0]}</span>
              <span className="role-chip">ADMIN</span>
            </Link>
          ) : (
            <span className="nav-user-badge" title={session.email}>
              {session.name.split(" ")[0]}
            </span>
          )}
          <button type="button" className="nav-pill" onClick={handleLogout}>
            Keluar
          </button>
        </>
      )}

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="auth-modal-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setOpen(false);
            }}
          >
          <div className="glass-panel-light modal-card" style={{ maxWidth: "460px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
              <div>
                <h2 id="auth-modal-title" style={{ fontSize: "1.25rem", fontWeight: 800 }}>
                  {mode === "login" ? "Masuk ke Akun Anda" : "Daftar Akun Baru"}
                </h2>
                <p style={{ fontSize: "0.82rem", color: "#334155", marginTop: "2px" }}>
                  {mode === "login"
                    ? "Satu pintu masuk untuk pelanggan maupun admin terdaftar."
                    : "Buat akun wisatawan untuk pemesanan cepat dan terverifikasi."}
                </p>
              </div>
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setOpen(false)}
                aria-label="Tutup"
              >
                Tutup
              </button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", margin: "16px 0" }}>
              <button
                type="button"
                className={mode === "login" ? "cta-btn" : "secondary-btn"}
                onClick={() => switchMode("login")}
              >
                Masuk
              </button>
              <button
                type="button"
                className={mode === "register" ? "cta-btn" : "secondary-btn"}
                onClick={() => switchMode("register")}
              >
                Daftar Akun
              </button>
            </div>

            {alert && (
              <div className="error-box" role="alert" style={{ marginBottom: "14px", display: "grid", gap: "8px" }}>
                <div>⚠ {alert}</div>
                {mode === "login" && alert.toLowerCase().includes("belum terdaftar") && (
                  <button
                    type="button"
                    className="cta-btn"
                    style={{ minHeight: "36px", fontSize: "0.82rem", width: "fit-content" }}
                    onClick={() => switchMode("register")}
                  >
                    Daftar Akun Baru Sekarang →
                  </button>
                )}
              </div>
            )}

            {info && (
              <div className="info-box" role="status" style={{ marginBottom: "14px" }}>
                {info}
              </div>
            )}

            {mode === "login" ? (
              <form onSubmit={handleLoginSubmit} noValidate style={{ display: "grid", gap: "12px" }}>
                <div className="field-group">
                  <label htmlFor="auth-email" className="field-label-dark">Email Terdaftar</label>
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    placeholder="nama@email.com"
                    className={`solid-input ${fieldErrors.email ? "input-error" : ""}`}
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setRequireTotp(false);
                      setDevTotpCode(null);
                      clearField("email");
                    }}
                    aria-invalid={Boolean(fieldErrors.email)}
                  />
                  {fieldErrors.email && <span className="field-error">⚠ {fieldErrors.email}</span>}
                </div>

                <div className="field-group">
                  <label htmlFor="auth-pass" className="field-label-dark">Kata Sandi</label>
                  <input
                    id="auth-pass"
                    type="password"
                    autoComplete="current-password"
                    placeholder="Masukkan kata sandi"
                    className={`solid-input ${fieldErrors.password ? "input-error" : ""}`}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      clearField("password");
                    }}
                    aria-invalid={Boolean(fieldErrors.password)}
                  />
                  {fieldErrors.password && <span className="field-error">⚠ {fieldErrors.password}</span>}
                </div>

                {requireTotp && (
                  <div className="field-group">
                    <label htmlFor="auth-totp" className="field-label-dark">
                      Kode Authenticator Admin (6 Digit Angka)
                    </label>
                    <input
                      id="auth-totp"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      placeholder="Contoh: 482910"
                      autoFocus
                      className={`solid-input ${fieldErrors.totp_code ? "input-error" : ""}`}
                      value={totpCode}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (/\D/.test(raw)) {
                          setFieldErrors((prev) => ({
                            ...prev,
                            totp_code: "TOTP hanya menerima 6 digit angka (0-9) dari Authenticator, bukan teks Secret.",
                          }));
                        } else {
                          clearField("totp_code");
                        }
                        setTotpCode(raw.replace(/\D/g, "").slice(0, 6));
                      }}
                      aria-invalid={Boolean(fieldErrors.totp_code)}
                    />
                    {fieldErrors.totp_code ? (
                      <span className="field-error">⚠ {fieldErrors.totp_code}</span>
                    ) : (
                      <span className="field-hint">
                        Ambil 6 digit angka aktif dari aplikasi Authenticator (Google Authenticator / Authy).
                      </span>
                    )}
                    {devTotpCode && (
                      <div
                        className="compress-badge"
                        style={{
                          justifyContent: "space-between",
                          width: "100%",
                          padding: "6px 12px",
                          marginTop: "4px",
                        }}
                      >
                        <span>
                          Mode Dev — Kode 6 digit aktif: <strong style={{ letterSpacing: "0.1em" }}>{devTotpCode}</strong>
                        </span>
                        <button
                          type="button"
                          className="secondary-btn"
                          style={{ minHeight: "28px", padding: "0 10px", fontSize: "0.75rem" }}
                          onClick={() => {
                            setTotpCode(devTotpCode);
                            clearField("totp_code");
                          }}
                        >
                          Isi Otomatis
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <button type="submit" className="cta-btn" disabled={busy} style={{ marginTop: "4px" }}>
                  {busy ? "Memverifikasi..." : requireTotp ? "Verifikasi & Masuk Dashboard" : "Masuk"}
                </button>
              </form>
            ) : (
              <form onSubmit={handleRegisterSubmit} noValidate style={{ display: "grid", gap: "11px" }}>
                <div className="field-group">
                  <label htmlFor="reg-name" className="field-label-dark">Nama Lengkap sesuai KTP</label>
                  <input
                    id="reg-name"
                    placeholder="Contoh: Budi Santoso"
                    className={`solid-input ${fieldErrors.full_name ? "input-error" : ""}`}
                    value={fullName}
                    onChange={(e) => {
                      setFullName(e.target.value);
                      clearField("full_name");
                    }}
                    aria-invalid={Boolean(fieldErrors.full_name)}
                  />
                  {fieldErrors.full_name && <span className="field-error">⚠ {fieldErrors.full_name}</span>}
                </div>

                <div className="field-group">
                  <label htmlFor="reg-email" className="field-label-dark">Email Aktif</label>
                  <input
                    id="reg-email"
                    type="email"
                    placeholder="wisatawan@email.com"
                    className={`solid-input ${fieldErrors.email ? "input-error" : ""}`}
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      clearField("email");
                    }}
                    aria-invalid={Boolean(fieldErrors.email)}
                  />
                  {fieldErrors.email && <span className="field-error">⚠ {fieldErrors.email}</span>}
                </div>

                <div className="form-two-col">
                  <div className="field-group">
                    <label htmlFor="reg-phone" className="field-label-dark">Nomor WhatsApp</label>
                    <input
                      id="reg-phone"
                      type="tel"
                      placeholder="081234567890"
                      className={`solid-input ${fieldErrors.phone ? "input-error" : ""}`}
                      value={phone}
                      onChange={(e) => {
                        setPhone(e.target.value);
                        clearField("phone");
                      }}
                      aria-invalid={Boolean(fieldErrors.phone)}
                    />
                    {fieldErrors.phone && <span className="field-error">⚠ {fieldErrors.phone}</span>}
                  </div>
                  <div className="field-group">
                    <label htmlFor="reg-dob" className="field-label-dark">Tanggal Lahir (≥ 18 thn)</label>
                    <input
                      id="reg-dob"
                      type="date"
                      className={`solid-input ${fieldErrors.birth_date ? "input-error" : ""}`}
                      value={birthDate}
                      onChange={(e) => {
                        setBirthDate(e.target.value);
                        clearField("birth_date");
                      }}
                      aria-invalid={Boolean(fieldErrors.birth_date)}
                    />
                    {fieldErrors.birth_date && <span className="field-error">⚠ {fieldErrors.birth_date}</span>}
                  </div>
                </div>

                <div className="field-group">
                  <label htmlFor="reg-pass" className="field-label-dark">Kata Sandi (min. 10 karakter)</label>
                  <input
                    id="reg-pass"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Minimal 10 karakter"
                    className={`solid-input ${fieldErrors.password ? "input-error" : ""}`}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      clearField("password");
                    }}
                    aria-invalid={Boolean(fieldErrors.password)}
                  />
                  {fieldErrors.password ? (
                    <span className="field-error">⚠ {fieldErrors.password}</span>
                  ) : (
                    <span className="field-hint">Gunakan kombinasi huruf &amp; angka agar akun aman.</span>
                  )}
                </div>

                <div className="field-group">
                  <label htmlFor="reg-pass2" className="field-label-dark">Konfirmasi Kata Sandi</label>
                  <input
                    id="reg-pass2"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Ulangi kata sandi"
                    className={`solid-input ${fieldErrors.confirmPassword ? "input-error" : ""}`}
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      clearField("confirmPassword");
                    }}
                    aria-invalid={Boolean(fieldErrors.confirmPassword)}
                  />
                  {fieldErrors.confirmPassword && (
                    <span className="field-error">⚠ {fieldErrors.confirmPassword}</span>
                  )}
                </div>

                <button type="submit" className="cta-btn" disabled={busy} style={{ marginTop: "4px" }}>
                  {busy ? "Mendaftarkan akun..." : "Daftar & Masuk"}
                </button>
              </form>
            )}
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
