import { query } from "@/lib/db";
import { CatalogClient } from "@/components/CatalogClient";
import type { CatalogVehicle } from "@/components/BookingWizard";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Katalog Armada Rental Danau Toba — Tao Toba Mobility",
  description:
    "Pilih motor matic Rp100.000/hari atau MPV 7 penumpang Rp400.000/hari di Parapat, Tomok, Tuktuk, Pangururan, dan Balige.",
};

async function loadInitialFleet(): Promise<{ vehicles: CatalogVehicle[]; dbReady: boolean }> {
  try {
    const now = Date.now() + 7 * 3_600_000;
    const start = new Date(now + 86_400_000).toISOString().slice(0, 10);
    const end = new Date(now + 2 * 86_400_000).toISOString().slice(0, 10);

    const res = await query<{
      id: string;
      type: "MOTOR" | "MPV";
      name: string;
      seats: number;
      engine_cc: number | null;
      transmission: string | null;
      photo_keys: string[];
      daily_rate_idr: string;
      driver_daily_idr: string;
      deposit_idr: string;
      partner_name: string;
      available: boolean;
    }>(
      `SELECT v.id, v.type, v.name, v.seats, v.engine_cc, v.transmission, v.photo_keys,
              r.vehicle_daily_idr AS daily_rate_idr, r.driver_daily_idr, r.deposit_idr,
              p.name AS partner_name,
              NOT EXISTS (
                SELECT 1 FROM availability_blocks ab
                 WHERE ab.vehicle_id = v.id
                   AND ab.released_at IS NULL
                   AND (ab.kind <> 'HOLD' OR ab.expires_at > now())
                   AND ab.period && daterange($1::date, $2::date, '[)')
              ) AS available
         FROM vehicles v
         JOIN partners p ON p.id = v.partner_id
         JOIN LATERAL (
           SELECT vehicle_daily_idr, driver_daily_idr, deposit_idr
             FROM vehicle_rates vr
            WHERE vr.vehicle_id = v.id AND vr.valid_during @> $1::date
            ORDER BY vr.created_at DESC LIMIT 1
         ) r ON true
        WHERE v.status = 'ACTIVE'
        ORDER BY v.type ASC, v.name ASC`,
      [start, end]
    );

    return {
      dbReady: true,
      vehicles: res.rows.map((r) => ({
        id: r.id,
        type: r.type,
        name: r.name,
        seats: r.seats,
        engine_cc: r.engine_cc,
        transmission: r.transmission,
        partner_name: r.partner_name,
        photos: r.photo_keys,
        available: r.available,
        daily_rate_idr: Number(r.daily_rate_idr),
        driver_daily_idr: Number(r.driver_daily_idr),
        deposit_idr: Number(r.deposit_idr),
      })),
    };
  } catch {
    return { dbReady: false, vehicles: [] };
  }
}

export default async function KendaraanPage() {
  const { vehicles, dbReady } = await loadInitialFleet();
  return <CatalogClient initialVehicles={vehicles} dbReady={dbReady} />;
}
