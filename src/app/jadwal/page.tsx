import { ScheduleClient } from "@/components/ScheduleClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Jadwal Rental Armada — Tao Toba Mobility",
  description:
    "Lihat jadwal ketersediaan dan masa sewa dari tanggal mulai sampai kembali untuk seluruh armada motor matic dan MPV Danau Toba.",
};

export default function JadwalPage() {
  const nowWib = new Date(Date.now() + 7 * 3_600_000);
  const initialMonth = nowWib.toISOString().slice(0, 7);
  return <ScheduleClient initialMonth={initialMonth} />;
}
