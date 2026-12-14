import { chromium } from "playwright-core";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const BASE_URL = "https://tao-toba-mobility.vercel.app";
const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const OUT_DIR = path.resolve("remotion-promo/public/recordings");
const RAW_DIR = path.resolve("remotion-promo/.tmp-recordings");

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(RAW_DIR, { recursive: true });

async function injectDemoPointer(page) {
  await page.evaluate(() => {
    if (document.getElementById("__demo_cursor")) return;
    const dot = document.createElement("div");
    dot.id = "__demo_cursor";
    dot.style.cssText = [
      "position:fixed",
      "left:640px",
      "top:360px",
      "width:22px",
      "height:22px",
      "border-radius:999px",
      "background:rgba(0,122,255,0.28)",
      "border:2.5px solid #007aff",
      "box-shadow:0 0 18px rgba(0,122,255,0.45)",
      "pointer-events:none",
      "z-index:2147483647",
      "transform:translate(-50%,-50%)",
      "transition:left 0.42s cubic-bezier(0.22,1,0.36,1), top 0.42s cubic-bezier(0.22,1,0.36,1), transform 0.16s ease",
    ].join(";");
    document.body.appendChild(dot);

    window.__moveCursor = (x, y) => {
      dot.style.left = `${x}px`;
      dot.style.top = `${y}px`;
    };
    window.__pulseClick = () => {
      dot.style.transform = "translate(-50%,-50%) scale(1.65)";
      setTimeout(() => {
        dot.style.transform = "translate(-50%,-50%) scale(1)";
      }, 220);
    };
    window.__smoothScrollTo = (targetY, durationMs = 1400) =>
      new Promise((resolve) => {
        const startY = window.scrollY;
        const diff = targetY - startY;
        const t0 = performance.now();
        function step(now) {
          const p = Math.min(1, (now - t0) / durationMs);
          const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
          window.scrollTo(0, startY + diff * ease);
          if (p < 1) requestAnimationFrame(step);
          else resolve();
        }
        requestAnimationFrame(step);
      });
  });
}

async function moveAndClick(page, locator, pauseAfter = 1100) {
  await locator.scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  if (!(await locator.isEnabled())) return false;
  const box = await locator.boundingBox();
  if (!box) return false;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.evaluate(([x, y]) => window.__moveCursor?.(x, y), [cx, cy]);
  await page.waitForTimeout(480);
  await page.evaluate(() => window.__pulseClick?.());
  await locator.click();
  await page.waitForTimeout(pauseAfter);
  return true;
}

async function recordClip(browser, name, fn) {
  const clipTmp = path.join(RAW_DIR, name);
  fs.mkdirSync(clipTmp, { recursive: true });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
    recordVideo: { dir: clipTmp, size: { width: 1280, height: 720 } },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  try {
    await fn(page);
  } finally {
    const video = page.video();
    await context.close();
    if (video) {
      const webmPath = await video.path();
      const outMp4 = path.join(OUT_DIR, `${name}.mp4`);
      execFileSync("ffmpeg", [
        "-y",
        "-i", webmPath,
        "-vf", "scale=1920:1080:flags=lanczos,fps=30",
        "-c:v", "libx264",
        "-preset", "fast",
        "-crf", "16",
        "-pix_fmt", "yuv420p",
        "-an",
        outMp4,
      ], { stdio: "inherit" });
      console.log(`Recorded ${outMp4}`);
    }
  }
}

async function main() {
  const browser = await chromium.launch({
    executablePath: EDGE_PATH,
    headless: true,
    args: ["--disable-blink-features=AutomationControlled"],
  });

  try {
    // 1. Catalog: search, filters, duration, scheme, vehicle detail, FAQ
    await recordClip(browser, "rec_01_catalog", async (page) => {
      await page.goto(`${BASE_URL}/kendaraan`, { waitUntil: "networkidle" });
      await injectDemoPointer(page);
      await page.waitForTimeout(1400);

      await page.evaluate(() => window.__smoothScrollTo(210, 1200));
      await page.waitForTimeout(500);

      // Click Motor Matic filter
      const motorBtn = page.getByRole("button", { name: /Motor Matic/i });
      if (await motorBtn.count()) await moveAndClick(page, motorBtn.first(), 1400);

      // Click Mobil MPV filter, then select an MPV card so Dengan Sopir is enabled
      const mpvBtn = page.getByRole("button", { name: /Mobil MPV/i });
      if (await mpvBtn.count()) await moveAndClick(page, mpvBtn.first(), 1200);

      const mpvCard = page.locator("article.vehicle-card").filter({ hasText: /Avanza|Zenix/i }).first();
      if (await mpvCard.count()) await moveAndClick(page, mpvCard, 900);

      // Toggle Dengan Sopir if enabled
      const sopirBtn = page.getByRole("button", { name: /Dengan Sopir/i });
      if (await sopirBtn.count()) await moveAndClick(page, sopirBtn.first(), 1400);

      // Back to Lepas Kunci & Semua
      const lepasBtn = page.getByRole("button", { name: /Lepas Kunci/i });
      if (await lepasBtn.count()) await moveAndClick(page, lepasBtn.first(), 900);

      // Click 3 Hari duration quick pill
      const dur3 = page.getByRole("button", { name: /^3 Hari/i });
      if (await dur3.count()) await moveAndClick(page, dur3.first(), 1300);

      // Click Semua kategori
      const allBtn = page.getByRole("button", { name: /Semua/i });
      if (await allBtn.count()) await moveAndClick(page, allBtn.first(), 1200);

      // Scroll through cards & open Detail modal
      await page.evaluate(() => window.__smoothScrollTo(520, 1400));
      await page.waitForTimeout(700);
      const detailBtn = page.getByRole("button", { name: /^Detail$/i });
      if (await detailBtn.count()) {
        await moveAndClick(page, detailBtn.first(), 2400);
        const closeDetail = page.getByRole("button", { name: /Tutup/i });
        if (await closeDetail.count()) await moveAndClick(page, closeDetail.first(), 900);
      }

      // Scroll down to Why Choose & FAQ
      await page.evaluate(() => window.__smoothScrollTo(1550, 2200));
      await page.waitForTimeout(1400);
      await page.evaluate(() => window.__smoothScrollTo(2400, 2000));
      await page.waitForTimeout(1600);
    });

    // 2. Booking Wizard live flow (Step 1 -> Step 2 Quote Breakdown)
    await recordClip(browser, "rec_02_booking", async (page) => {
      await page.goto(`${BASE_URL}/kendaraan`, { waitUntil: "networkidle" });
      await injectDemoPointer(page);
      await page.waitForTimeout(900);
      await page.evaluate(() => window.__smoothScrollTo(480, 1000));
      await page.waitForTimeout(600);

      const rentBtn = page.getByRole("button", { name: /Pilih & Sewa|Sewa Unit/i });
      if (await rentBtn.count()) {
        await moveAndClick(page, rentBtn.first(), 1600);
      }

      // Inside Wizard Step 1: change duration & pickup point
      const wiz3 = page.getByRole("button", { name: /^3 Hari$/i });
      if (await wiz3.count()) await moveAndClick(page, wiz3.last(), 1300);

      const nextQuoteBtn = page.getByRole("button", { name: /Hitung Total/i });
      if (await nextQuoteBtn.count()) {
        await moveAndClick(page, nextQuoteBtn.first(), 2800);
      }

      // Step 2 visible! Toggle Daftar Akun Baru & inspect quote box
      const regTab = page.getByRole("button", { name: /Daftar Akun Baru/i });
      if (await regTab.count()) await moveAndClick(page, regTab.first(), 1800);

      const loginTab = page.getByRole("button", { name: /Sudah Punya Akun/i });
      if (await loginTab.count()) await moveAndClick(page, loginTab.first(), 1500);
    });

    // 3. Jadwal Real-Time Calendar
    await recordClip(browser, "rec_03_jadwal", async (page) => {
      await page.goto(`${BASE_URL}/jadwal`, { waitUntil: "networkidle" });
      await injectDemoPointer(page);
      await page.waitForTimeout(1800);

      await page.evaluate(() => window.__smoothScrollTo(280, 1400));
      await page.waitForTimeout(1200);

      // Click next month button if available
      const nextMonth = page.getByRole("button", { name: /Berikutnya|→|>/i });
      if (await nextMonth.count()) await moveAndClick(page, nextMonth.first(), 1800);

      const prevMonth = page.getByRole("button", { name: /Sebelumnya|←|</i });
      if (await prevMonth.count()) await moveAndClick(page, prevMonth.first(), 1400);

      await page.evaluate(() => window.__smoothScrollTo(760, 1800));
      await page.waitForTimeout(1800);
    });

    // 4. Pesanan Saya & Syarat Sewa
    await recordClip(browser, "rec_04_pesanan_syarat", async (page) => {
      await page.goto(`${BASE_URL}/pesanan`, { waitUntil: "networkidle" });
      await injectDemoPointer(page);
      await page.waitForTimeout(2000);
      await page.evaluate(() => window.__smoothScrollTo(260, 1200));
      await page.waitForTimeout(1400);

      const syaratNav = page.getByRole("link", { name: /Syarat Sewa/i });
      if (await syaratNav.count()) await moveAndClick(page, syaratNav.first(), 1800);
      await injectDemoPointer(page);
      await page.evaluate(() => window.__smoothScrollTo(550, 2200));
      await page.waitForTimeout(1500);
      await page.evaluate(() => window.__smoothScrollTo(1250, 2200));
      await page.waitForTimeout(1500);
    });

    // 5. Panduan Rute Wisata Danau Toba
    await recordClip(browser, "rec_05_rute", async (page) => {
      await page.goto(`${BASE_URL}/panduan-rute`, { waitUntil: "networkidle" });
      await injectDemoPointer(page);
      await page.waitForTimeout(2200);
      await page.evaluate(() => window.__smoothScrollTo(420, 1800));
      await page.waitForTimeout(1800);
      await page.evaluate(() => window.__smoothScrollTo(980, 2000));
      await page.waitForTimeout(1800);
      await page.evaluate(() => window.__smoothScrollTo(1550, 2000));
      await page.waitForTimeout(1800);
    });

    // 6. Admin Portal 2FA TOTP Screen
    await recordClip(browser, "rec_06_admin", async (page) => {
      await page.goto(`${BASE_URL}/admin`, { waitUntil: "networkidle" });
      await injectDemoPointer(page);
      await page.waitForTimeout(2200);
      await page.evaluate(() => window.__smoothScrollTo(180, 1200));
      await page.waitForTimeout(2000);
    });
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
