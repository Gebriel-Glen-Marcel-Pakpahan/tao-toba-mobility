import fs from "node:fs/promises";
import path from "node:path";
import QRCode from "qrcode";
import { closePool, query } from "../src/lib/db";
import {
  buildOtpAuthUri,
  decryptAesGcm,
  encryptAesGcm,
  generateTotpSecret,
  hashPassword,
} from "../src/lib/crypto";

function parseArgs(argv: string[]) {
  let email = "mugiiistore@gmail.com";
  let rotate = false;
  let pngOnly = false;
  let newPassword: string | null = null;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--rotate") {
      rotate = true;
    } else if (arg === "--png-only") {
      pngOnly = true;
    } else if (arg === "--password" && argv[i + 1]) {
      newPassword = argv[++i]!;
    } else if (arg === "--email" && argv[i + 1]) {
      email = argv[++i]!;
    } else if (!arg.startsWith("--") && arg.includes("@")) {
      email = arg;
    }
  }
  return { email: email.trim().toLowerCase(), rotate, pngOnly, newPassword };
}

async function main(): Promise<void> {
  const { email, rotate, pngOnly, newPassword } = parseArgs(process.argv.slice(2));

  const res = await query<{
    id: string;
    email: string;
    full_name: string;
    role: string;
    totp_secret_enc: Buffer | null;
    is_active: boolean;
  }>(
    `SELECT id, email, full_name, role, totp_secret_enc, is_active
       FROM staff_users
      WHERE lower(email) = $1`,
    [email]
  );

  const staff = res.rows[0];
  if (!staff) {
    console.error(`Akun staf tidak ditemukan: ${email}`);
    process.exit(1);
  }

  let secretBase32: string;
  if (rotate || !staff.totp_secret_enc) {
    secretBase32 = generateTotpSecret();
    await query(`UPDATE staff_users SET totp_secret_enc = $1 WHERE id = $2`, [
      encryptAesGcm(secretBase32),
      staff.id,
    ]);
  } else {
    secretBase32 = decryptAesGcm(staff.totp_secret_enc);
  }

  if (newPassword) {
    if (newPassword.length < 10) {
      console.error("Kata sandi baru minimal 10 karakter.");
      process.exit(1);
    }
    await query(`UPDATE staff_users SET password_hash = $1 WHERE id = $2`, [
      hashPassword(newPassword),
      staff.id,
    ]);
  }

  const uri = buildOtpAuthUri(staff.email, secretBase32);
  const outDir = path.resolve(process.cwd(), "storage", "totp-qr");
  await fs.mkdir(outDir, { recursive: true });
  const slug = staff.email.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
  const pngPath = path.join(outDir, `${slug}.png`);

  await QRCode.toFile(pngPath, uri, {
    width: 360,
    margin: 2,
    errorCorrectionLevel: "M",
  });

  console.log(`Staf: ${staff.full_name} (${staff.email}) [${staff.role}]`);
  console.log(`Status TOTP: ${rotate ? "DIROTASI (secret baru tersimpan di Neon)" : "AKTIF"}`);
  if (newPassword) {
    console.log("Kata sandi: DIPERBARUI (Argon2id tersimpan di Neon)");
  }
  console.log(`QR PNG: ${pngPath}`);

  if (!pngOnly) {
    const terminalQr = await QRCode.toString(uri, { type: "terminal", small: true });
    console.log("\nPindai QR ini di Google Authenticator / Authy / Microsoft Authenticator:\n");
    console.log(terminalQr);
    console.log(`Manual Setup Key (Base32): ${secretBase32}`);
    console.log("Catatan: hapus file PNG setelah selesai memindai.");
  }
}

main()
  .catch((err) => {
    console.error("Gagal menyiapkan TOTP:", err);
    process.exit(1);
  })
  .finally(async () => {
    await closePool();
  });
