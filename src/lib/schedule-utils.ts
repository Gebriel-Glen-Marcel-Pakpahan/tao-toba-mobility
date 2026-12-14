const MONTHS_ID = [
  "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
  "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
] as const;

const MONTHS_FULL_ID = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
] as const;

export function formatMonthLabelId(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  if (!y || !m || m < 1 || m > 12) return ym;
  return `${MONTHS_FULL_ID[m - 1]} ${y}`;
}

export function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y!, m! - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function formatShortDateId(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return ymd;
  return `${d} ${MONTHS_ID[m - 1]} ${y}`;
}

export function diffDaysYmd(startYmd: string, endYmd: string): number {
  const diff = Math.round(
    (Date.parse(`${endYmd}T00:00:00Z`) - Date.parse(`${startYmd}T00:00:00Z`)) / 86_400_000
  );
  return Math.max(1, diff);
}

/**
 * Clamp a half-open [startDate, endDate) block to [monthStart, monthEndExclusive)
 * and return percentage left/width for a 1..daysInMonth timeline bar.
 */
export function computeTimelineSegment(opts: {
  startDate: string;
  endDate: string;
  monthStart: string;
  monthEndExclusive: string;
  daysInMonth: number;
}): { leftPct: number; widthPct: number } | null {
  const mStart = Date.parse(`${opts.monthStart}T00:00:00Z`);
  const mEnd = Date.parse(`${opts.monthEndExclusive}T00:00:00Z`);
  const bStart = Math.max(mStart, Date.parse(`${opts.startDate}T00:00:00Z`));
  const bEnd = Math.min(mEnd, Date.parse(`${opts.endDate}T00:00:00Z`));
  if (bEnd <= bStart || opts.daysInMonth <= 0) return null;

  const startOffsetDays = (bStart - mStart) / 86_400_000;
  const spanDays = (bEnd - bStart) / 86_400_000;
  return {
    leftPct: Number(((startOffsetDays / opts.daysInMonth) * 100).toFixed(2)),
    widthPct: Number(((spanDays / opts.daysInMonth) * 100).toFixed(2)),
  };
}
