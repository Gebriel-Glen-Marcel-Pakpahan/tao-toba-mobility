export type FieldErrors = Record<string, string>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const NAME_RE = /^[A-Za-z\s.'-]+$/;
const PHONE_E164_ID_RE = /^\+628\d{8,11}$/;
const DATE_YMD_RE = /^\d{4}-\d{2}-\d{2}$/;
const NIK_RE = /^\d{16}$/;

export function normalizePhoneId(raw: string): string {
  const cleaned = raw.replace(/[\s\-().]/g, "");
  if (cleaned.startsWith("08")) return `+62${cleaned.slice(1)}`;
  if (cleaned.startsWith("628")) return `+${cleaned}`;
  return cleaned;
}

export function isAtLeast18(birthDateYmd: string, nowMs = Date.now()): boolean {
  if (!DATE_YMD_RE.test(birthDateYmd)) return false;
  const parsed = Date.parse(`${birthDateYmd}T00:00:00Z`);
  if (!Number.isFinite(parsed)) return false;
  return nowMs - parsed >= 18 * 365.25 * 86_400_000;
}

export function validateLoginInput(input: {
  email: string;
  password: string;
  requireTotp?: boolean;
  totpCode?: string;
}): FieldErrors {
  const errors: FieldErrors = {};
  const email = input.email.trim();
  if (!email) {
    errors.email = "Email wajib diisi.";
  } else if (!EMAIL_RE.test(email)) {
    errors.email = "Format email tidak valid (contoh: nama@email.com).";
  }

  if (!input.password) {
    errors.password = "Kata sandi wajib diisi.";
  }

  if (input.requireTotp) {
    const code = (input.totpCode ?? "").trim();
    if (!/^\d{6}$/.test(code)) {
      errors.totp_code = "Kode verifikasi (TOTP) harus tepat 6 digit angka.";
    }
  }
  return errors;
}

export function validateRegisterInput(input: {
  email: string;
  password: string;
  confirmPassword?: string;
  full_name: string;
  phone: string;
  birth_date: string;
}): FieldErrors {
  const errors: FieldErrors = {};

  const name = input.full_name.trim();
  if (!name) {
    errors.full_name = "Nama lengkap sesuai KTP wajib diisi.";
  } else if (name.length < 3) {
    errors.full_name = "Nama lengkap minimal 3 karakter.";
  } else if (name.length > 100) {
    errors.full_name = "Nama lengkap maksimal 100 karakter.";
  } else if (!NAME_RE.test(name)) {
    errors.full_name = "Nama hanya boleh berisi huruf, spasi, titik, apostrof, atau tanda hubung (tanpa angka).";
  }

  const email = input.email.trim();
  if (!email) {
    errors.email = "Email wajib diisi.";
  } else if (!EMAIL_RE.test(email)) {
    errors.email = "Format email tidak valid (contoh: wisatawan@email.com).";
  }

  const normalizedPhone = normalizePhoneId(input.phone);
  if (!input.phone.trim()) {
    errors.phone = "Nomor WhatsApp wajib diisi.";
  } else if (!PHONE_E164_ID_RE.test(normalizedPhone)) {
    errors.phone = "Format WhatsApp tidak valid. Gunakan 08... atau +628... (10-13 digit).";
  }

  if (!input.birth_date) {
    errors.birth_date = "Tanggal lahir wajib diisi.";
  } else if (!DATE_YMD_RE.test(input.birth_date)) {
    errors.birth_date = "Format tanggal lahir harus YYYY-MM-DD.";
  } else if (!isAtLeast18(input.birth_date)) {
    errors.birth_date = "Usia penyewa minimal 18 tahun sesuai syarat sewa.";
  }

  if (!input.password) {
    errors.password = "Kata sandi wajib diisi.";
  } else if (input.password.length < 10) {
    errors.password = `Kata sandi minimal 10 karakter (saat ini ${input.password.length} karakter).`;
  } else if (input.password.length > 128) {
    errors.password = "Kata sandi maksimal 128 karakter.";
  }

  if (input.confirmPassword !== undefined && input.confirmPassword !== input.password) {
    errors.confirmPassword = "Konfirmasi kata sandi tidak cocok.";
  }

  return errors;
}

export function validateRenterInput(input: {
  full_name: string;
  phone: string;
  nik: string;
  birth_date: string;
}): FieldErrors {
  const errors: FieldErrors = {};

  const name = input.full_name.trim();
  if (!name || name.length < 3 || !NAME_RE.test(name)) {
    errors.full_name = "Nama lengkap sesuai KTP minimal 3 huruf tanpa angka.";
  }

  const normalizedPhone = normalizePhoneId(input.phone);
  if (!PHONE_E164_ID_RE.test(normalizedPhone)) {
    errors.phone = "Format WhatsApp harus diawali 08... atau +628... (10-13 digit).";
  }

  if (!NIK_RE.test(input.nik.trim())) {
    errors.nik = `NIK wajib tepat 16 digit angka (saat ini ${input.nik.trim().length} digit).`;
  }

  if (!isAtLeast18(input.birth_date)) {
    errors.birth_date = "Penyewa harus berusia minimal 18 tahun.";
  }

  return errors;
}

const ISSUE_LABEL: Record<string, string> = {
  ALREADY_EXISTS: "Email ini sudah terdaftar. Silakan masuk atau gunakan email lain.",
  MIN_AGE_18: "Usia penyewa minimal 18 tahun.",
  MUST_BE_16_DIGITS: "NIK wajib tepat 16 digit angka.",
  WRONG_SIM_CLASS: "Golongan SIM tidak sesuai dengan jenis kendaraan.",
  EXPIRED_SIM: "Masa berlaku SIM harus melampaui tanggal pengembalian.",
};

export function extractApiErrors(json: unknown, fallback: string): {
  summary: string;
  fieldErrors: FieldErrors;
} {
  const errObj = (json as {
    error?: { message?: string; details?: Array<{ field?: string; issue?: string }> };
  })?.error;

  const fieldErrors: FieldErrors = {};
  if (Array.isArray(errObj?.details)) {
    for (const d of errObj.details) {
      if (d.field && d.issue) {
        fieldErrors[d.field] = ISSUE_LABEL[d.issue] ?? d.issue;
      }
    }
  }

  const firstDetail = Object.values(fieldErrors)[0];
  const rawMsg = errObj?.message ?? fallback;
  const summary =
    firstDetail && rawMsg === "Data masukan tidak valid."
      ? `Periksa kembali isian Anda: ${firstDetail}`
      : rawMsg;

  return { summary, fieldErrors };
}
