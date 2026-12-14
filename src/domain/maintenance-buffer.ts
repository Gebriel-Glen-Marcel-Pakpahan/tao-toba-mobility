export interface ScheduleInterval {
  kind: "HOLD" | "CONFIRMED" | "MAINTENANCE";
  start_date: string;
  end_date: string;
}

export interface NextAvailableInfo {
  next_start_date: string;
  next_end_date: string;
  maintenance_window: {
    start_date: string;
    end_date: string;
    days: 1 | 2;
    reason: string;
  } | null;
}

export function addDaysYmd(ymd: string, days: number): string {
  const ms = Date.parse(`${ymd}T00:00:00Z`) + days * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

export function diffDays(startYmd: string, endYmd: string): number {
  return Math.max(
    1,
    Math.round((Date.parse(`${endYmd}T00:00:00Z`) - Date.parse(`${startYmd}T00:00:00Z`)) / 86_400_000)
  );
}

/**
 * Automatic post-rental maintenance window (1 to 2 days depending on usage):
 * - 2 days: damage reported, rental >= 4 days, or MPV >= 3 days
 * - 1 day: standard short rental (1-3 days motor, 1-2 days MPV)
 */
export function computeMaintenanceDays(opts: {
  rentalDays: number;
  vehicleType: "MOTOR" | "MPV";
  hasDamage?: boolean;
  }): 1 | 2 {
  if (opts.hasDamage) return 2;
  if (opts.rentalDays >= 4) return 2;
  if (opts.vehicleType === "MPV" && opts.rentalDays >= 3) return 2;
  return 1;
}

export function maintenanceReasonText(days: 1 | 2, rentalDays: number): string {
  return days === 2
    ? `Perawatan menyeluruh 2 hari pasca pemakaian ${rentalDays} hari`
    : `Perawatan rutin & pengecekan 1 hari pasca pemakaian ${rentalDays} hari`;
}

export function computeNextAvailableSlot(opts: {
  requestedStart: string;
  requestedDays: number;
  vehicleType: "MOTOR" | "MPV";
  blocks: readonly ScheduleInterval[];
}): NextAvailableInfo {
  const duration = Math.max(1, opts.requestedDays);

  // Build effective intervals:
  // - If a rental block (CONFIRMED/HOLD) already has an explicit MAINTENANCE or another block
  //   starting on its end_date, don't invent a duplicate virtual maintenance window on top of it.
  // - Otherwise, attach the 1-2 day post-return maintenance buffer after the rental block.
  const effective: Array<{
    start: string;
    end: string;
    maint?: { start_date: string; end_date: string; days: 1 | 2; reason: string };
  }> = [];

  for (const b of opts.blocks) {
    if (b.kind === "MAINTENANCE") {
      const days = (diffDays(b.start_date, b.end_date) >= 2 ? 2 : 1) as 1 | 2;
      effective.push({
        start: b.start_date,
        end: b.end_date,
        maint: {
          start_date: b.start_date,
          end_date: b.end_date,
          days,
          reason: `Masa perawatan terjadwal (${days} hari)`,
        },
      });
    } else {
      const hasFollowUpBlock = opts.blocks.some(
        (other) => other !== b && other.start_date === b.end_date
      );
      if (hasFollowUpBlock) {
        effective.push({
          start: b.start_date,
          end: b.end_date,
        });
      } else {
        const rentalDays = diffDays(b.start_date, b.end_date);
        const maintDays = computeMaintenanceDays({ rentalDays, vehicleType: opts.vehicleType });
        const maintEnd = addDaysYmd(b.end_date, maintDays);
        effective.push({
          start: b.start_date,
          end: maintEnd,
          maint: {
            start_date: b.end_date,
            end_date: maintEnd,
            days: maintDays,
            reason: maintenanceReasonText(maintDays, rentalDays),
          },
        });
      }
    }
  }

  effective.sort((a, b) => a.start.localeCompare(b.start));

  let candidateStart = opts.requestedStart;
  let lastBlockingMaint: NextAvailableInfo["maintenance_window"] = null;

  for (let guard = 0; guard < 60; guard++) {
    const candidateEnd = addDaysYmd(candidateStart, duration);
    const conflict = effective.find((iv) => iv.start < candidateEnd && iv.end > candidateStart);
    if (!conflict) break;
    candidateStart = conflict.end;
    if (conflict.maint) lastBlockingMaint = conflict.maint;
  }

  // If requestedStart didn't directly overlap, but there are upcoming blocks and the caller needs
  // the slot after usage & maintenance, also capture the latest maintenance window for display.
  if (!lastBlockingMaint && effective.length > 0) {
    const withMaint = [...effective].reverse().find((iv) => iv.maint);
    if (withMaint?.maint) {
      lastBlockingMaint = withMaint.maint;
    }
  }

  return {
    next_start_date: candidateStart,
    next_end_date: addDaysYmd(candidateStart, duration),
    maintenance_window: lastBlockingMaint,
  };
}
