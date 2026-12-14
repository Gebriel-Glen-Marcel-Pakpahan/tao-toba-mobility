import fs from "node:fs";
import path from "node:path";

function loadDotEnvIfNeeded(): void {
  if (process.env.DATABASE_URL) return;
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

loadDotEnvIfNeeded();

function getEnv(key: string, fallback: string): string {
  return process.env[key] ?? fallback;
}

export const env = {
  databaseUrl: () =>
    getEnv(
      "DATABASE_URL",
      "postgresql://postgres:postgres@127.0.0.1:5432/tao_toba_mobility"
    ),
  encryptionKeyHex: () =>
    getEnv(
      "APP_ENCRYPTION_KEY",
      "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
    ),
  authTokenSecret: () =>
    getEnv("AUTH_TOKEN_SECRET", "dev-change-this-auth-secret-min-32-chars-toba"),
  staffTokenSecret: () =>
    getEnv("STAFF_TOKEN_SECRET", "dev-change-this-staff-secret-min-32-chars-toba"),
  quoteTokenSecret: () =>
    getEnv("QUOTE_TOKEN_SECRET", "dev-change-this-quote-secret-min-32-chars-toba"),
  voucherHmacSecret: () =>
    getEnv("VOUCHER_HMAC_SECRET", "dev-change-this-voucher-hmac-secret-32-chars"),
  webhookSigningSecret: () =>
    getEnv("WEBHOOK_SIGNING_SECRET", "dev-fake-gateway-webhook-secret-32-chars"),
  relaygateWebhookSecret: () =>
    process.env.RELAYGATE_WEBHOOK_SECRET ||
    getEnv("WEBHOOK_SIGNING_SECRET", "dev-fake-gateway-webhook-secret-32-chars"),
  appBaseUrl: () => {
    if (process.env.APP_BASE_URL) return process.env.APP_BASE_URL.replace(/\/$/, "");
    if (process.env.URL) return process.env.URL.replace(/\/$/, "");
    if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
      return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
    }
    if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
    return "http://localhost:3000";
  },
  paymentProvider: () => getEnv("PAYMENT_PROVIDER", "FAKE"),
  waAdminNumber: () => getEnv("WA_ADMIN_NUMBER", "6285973023210"),
  emergencyNumber: () => getEnv("EMERGENCY_NUMBER", "6285973023210"),
  alertOncallEmail: () => getEnv("ALERT_ONCALL_EMAIL", "ops@taotoba.id"),
  policyVersion: () => getEnv("POLICY_VERSION", "2026-12-01"),
  storageDir: () => path.resolve(process.cwd(), getEnv("STORAGE_DIR", "./storage")),
} as const;
