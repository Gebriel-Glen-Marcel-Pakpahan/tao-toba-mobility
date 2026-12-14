import { runDailyRetentionPurge, runFiveMinuteJobs, runOneMinuteJobs } from "./jobs";

export { runDailyRetentionPurge, runFiveMinuteJobs, runOneMinuteJobs };

function safeRun(label: string, fn: () => Promise<unknown>): void {
  fn().catch((err) => {
    process.stderr.write(`[worker:${label}] transient error: ${String(err)}\n`);
  });
}

if (require.main === module) {
  process.stdout.write("Tao Toba Mobility worker aktif.\n");
  safeRun("1m", runOneMinuteJobs);
  safeRun("5m", runFiveMinuteJobs);
  setInterval(() => safeRun("1m", runOneMinuteJobs), 60_000);
  setInterval(() => safeRun("5m", runFiveMinuteJobs), 5 * 60_000);
  setInterval(() => {
    const wibHour = (new Date().getUTCHours() + 7) % 24;
    if (wibHour === 2) safeRun("daily", runDailyRetentionPurge);
  }, 3_600_000);
}
