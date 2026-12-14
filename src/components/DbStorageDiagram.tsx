"use client";

import { useState } from "react";

export interface DbStatsData {
  database_size_bytes: number;
  database_size_pretty: string;
  storage_quota_bytes: number;
  storage_quota_pretty: string;
  remaining_bytes: number;
  remaining_pretty: string;
  used_percent: number;
  remaining_percent: number;
  toast_compression: string;
  lz4_columns_count: number;
  cache_hit_ratio: number;
  table_count: number;
  total_live_rows: number;
  total_dead_rows: number;
  private_files_count: number;
  private_files_bytes: number;
  private_files_pretty: string;
  breakdown: {
    heap_bytes: number;
    heap_pretty: string;
    index_bytes: number;
    index_pretty: string;
    toast_bytes: number;
    toast_pretty: string;
    system_bytes: number;
    system_pretty: string;
  };
  tables: Array<{
    table_name: string;
    total_bytes: number;
    heap_bytes: number;
    index_bytes: number;
    toast_bytes: number;
    total_pretty: string;
    toast_pretty: string;
    live_rows: number;
    dead_rows: number;
    share_pct: number;
  }>;
}

export function DbStorageDiagram(props: {
  stats: DbStatsData;
  onPrune: () => void;
  pruning?: boolean;
}) {
  const { stats } = props;
  const [activeSeg, setActiveSeg] = useState<string | null>(null);

  const radius = 68;
  const circumference = 2 * Math.PI * radius;
  const visualUsedPct = Math.max(stats.used_percent, stats.database_size_bytes > 0 ? 1.5 : 0);
  const usedDash = (visualUsedPct / 100) * circumference;

  const statusTone =
    stats.used_percent >= 85
      ? { label: "Kritis", color: "#dc2626", bg: "rgba(220, 38, 38, 0.14)", ringA: "#ef4444", ringB: "#b91c1c" }
      : stats.used_percent >= 65
        ? { label: "Perhatian", color: "#b45309", bg: "rgba(245, 158, 11, 0.16)", ringA: "#f59e0b", ringB: "#d97706" }
        : { label: "Sehat & Lega", color: "#0f766e", bg: "rgba(20, 184, 166, 0.15)", ringA: "#14b8a6", ringB: "#0ea5e9" };

  const totalDb = Math.max(1, stats.database_size_bytes);
  const segments = [
    {
      key: "heap",
      label: "Data Tabel",
      bytes: stats.breakdown.heap_bytes,
      pretty: stats.breakdown.heap_pretty,
      pctOfDb: Number(((stats.breakdown.heap_bytes / totalDb) * 100).toFixed(1)),
      color: "#0ea5e9",
    },
    {
      key: "index",
      label: "Indeks Cepat",
      bytes: stats.breakdown.index_bytes,
      pretty: stats.breakdown.index_pretty,
      pctOfDb: Number(((stats.breakdown.index_bytes / totalDb) * 100).toFixed(1)),
      color: "#14b8a6",
    },
    {
      key: "toast",
      label: "TOAST & Dokumen (LZ4)",
      bytes: stats.breakdown.toast_bytes,
      pretty: stats.breakdown.toast_pretty,
      pctOfDb: Number(((stats.breakdown.toast_bytes / totalDb) * 100).toFixed(1)),
      color: "#8b5cf6",
    },
    {
      key: "system",
      label: "Katalog PostgreSQL",
      bytes: stats.breakdown.system_bytes,
      pretty: stats.breakdown.system_pretty,
      pctOfDb: Number(((stats.breakdown.system_bytes / totalDb) * 100).toFixed(1)),
      color: "#64748b",
    },
  ];

  const maxTableBytes = Math.max(1, ...stats.tables.map((t) => t.total_bytes));

  return (
    <div className="glass-subcard db-viz-card">
      <div className="db-viz-header">
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <h2 style={{ fontSize: "1.05rem", fontWeight: 800 }}>
              Kapasitas &amp; Diagram Penyimpanan Database (Neon PostgreSQL)
            </h2>
            <span
              style={{
                padding: "3px 10px",
                borderRadius: "99px",
                fontSize: "0.74rem",
                fontWeight: 800,
                background: statusTone.bg,
                color: statusTone.color,
              }}
            >
              {statusTone.label}
            </span>
          </div>
          <p style={{ fontSize: "0.82rem", color: "#334155", marginTop: "3px" }}>
            Kompresi aktif: <strong>{stats.toast_compression.toUpperCase()}</strong> ({stats.lz4_columns_count} kolom varlena) &middot;{" "}
            {stats.table_count} tabel &middot; {stats.total_live_rows.toLocaleString("id-ID")} baris aktif
          </p>
        </div>
        <button
          type="button"
          className="secondary-btn"
          disabled={props.pruning}
          onClick={props.onPrune}
        >
          {props.pruning ? "Membersihkan..." : "Bersihkan Cache & VACUUM"}
        </button>
      </div>

      {/* Top visualization row: Radial Donut Gauge + Quota & Health Metrics */}
      <div className="db-viz-grid">
        <div className="db-gauge-wrap">
          <svg
            viewBox="0 0 180 180"
            className="db-gauge-svg"
            role="img"
            aria-label={`Penggunaan database ${stats.used_percent}% dari ${stats.storage_quota_pretty}, tersisa ${stats.remaining_pretty}`}
          >
            <defs>
              <linearGradient id="dbGaugeGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={statusTone.ringA} />
                <stop offset="100%" stopColor={statusTone.ringB} />
              </linearGradient>
            </defs>
            {/* Background remaining space ring */}
            <circle
              cx="90"
              cy="90"
              r={radius}
              fill="none"
              stroke="rgba(148, 163, 184, 0.28)"
              strokeWidth="16"
            />
            {/* Used space arc */}
            <circle
              cx="90"
              cy="90"
              r={radius}
              fill="none"
              stroke="url(#dbGaugeGrad)"
              strokeWidth="16"
              strokeLinecap="round"
              strokeDasharray={`${usedDash} ${circumference}`}
              transform="rotate(-90 90 90)"
              style={{ transition: "stroke-dasharray 0.7s cubic-bezier(0.16, 1, 0.3, 1)" }}
            />
            <text
              x="90"
              y="76"
              textAnchor="middle"
              fill="#475569"
              fontSize="10.5"
              fontWeight="700"
            >
              SISA RUANG
            </text>
            <text
              x="90"
              y="101"
              textAnchor="middle"
              fill="#091d30"
              fontSize="21"
              fontWeight="800"
            >
              {stats.remaining_percent.toFixed(1)}%
            </text>
            <text
              x="90"
              y="120"
              textAnchor="middle"
              fill={statusTone.color}
              fontSize="11"
              fontWeight="800"
            >
              {stats.remaining_pretty}
            </text>
          </svg>
          <div style={{ fontSize: "0.78rem", color: "#334155", textAlign: "center", marginTop: "4px" }}>
            Terpakai <strong>{stats.database_size_pretty}</strong> dari <strong>{stats.storage_quota_pretty}</strong> ({stats.used_percent}%)
          </div>
        </div>

        <div className="db-metrics-col">
          <div className="db-kpi-grid">
            <div className="db-kpi-tile">
              <div className="db-kpi-label">Terpakai</div>
              <div className="db-kpi-val" style={{ color: "#0369a1" }}>{stats.database_size_pretty}</div>
              <div className="db-kpi-sub">{stats.used_percent}% dari kuota</div>
            </div>
            <div className="db-kpi-tile">
              <div className="db-kpi-label">Sisa Penyimpanan</div>
              <div className="db-kpi-val" style={{ color: "#0f766e" }}>{stats.remaining_pretty}</div>
              <div className="db-kpi-sub">Batas {stats.storage_quota_pretty}</div>
            </div>
            <div className="db-kpi-tile">
              <div className="db-kpi-label">Efisiensi Cache RAM</div>
              <div className="db-kpi-val">{stats.cache_hit_ratio.toFixed(1)}%</div>
              <div className="db-kpi-sub">{stats.total_dead_rows} dead tuples</div>
            </div>
            <div className="db-kpi-tile">
              <div className="db-kpi-label">Dokumen Terenkripsi</div>
              <div className="db-kpi-val">{stats.private_files_pretty}</div>
              <div className="db-kpi-sub">{stats.private_files_count} berkas (Brotli + AES)</div>
            </div>
          </div>

          {/* Interactive composition bar of used DB space */}
          <div className="db-comp-box">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <span style={{ fontSize: "0.8rem", fontWeight: 800, color: "#091d30" }}>
                Komposisi Ruang Terpakai ({stats.database_size_pretty})
              </span>
              {activeSeg && (
                <span style={{ fontSize: "0.76rem", fontWeight: 700, color: "#0f766e" }}>
                  {segments.find((s) => s.key === activeSeg)?.label}:{" "}
                  {segments.find((s) => s.key === activeSeg)?.pretty}
                </span>
              )}
            </div>
            <div className="db-stacked-bar" role="list" aria-label="Komposisi penyimpanan database">
              {segments.map((s) => {
                const widthPct = Math.max(s.bytes > 0 ? 3 : 0, (s.bytes / totalDb) * 100);
                return (
                  <button
                    key={s.key}
                    type="button"
                    role="listitem"
                    title={`${s.label}: ${s.pretty} (${s.pctOfDb}%)`}
                    onMouseEnter={() => setActiveSeg(s.key)}
                    onMouseLeave={() => setActiveSeg(null)}
                    onClick={() => setActiveSeg((prev) => (prev === s.key ? null : s.key))}
                    style={{
                      width: `${widthPct}%`,
                      background: s.color,
                      opacity: activeSeg && activeSeg !== s.key ? 0.45 : 1,
                    }}
                    className="db-stacked-seg"
                  />
                );
              })}
            </div>
            <div className="db-legend-row">
              {segments.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  className={`db-legend-chip ${activeSeg === s.key ? "active" : ""}`}
                  onClick={() => setActiveSeg((prev) => (prev === s.key ? null : s.key))}
                >
                  <span className="db-dot" style={{ background: s.color }} />
                  <span>{s.label}</span>
                  <strong>{s.pretty}</strong>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Horizontal bar chart of top tables */}
      <div className="db-tables-section">
        <div style={{ fontSize: "0.84rem", fontWeight: 800, color: "#091d30", marginBottom: "8px" }}>
          Distribusi Ukuran Tabel Terbesar (Data + Indeks + TOAST)
        </div>
        <div className="db-bar-list">
          {stats.tables.map((t) => {
            const barWidth = Math.max(4, Math.round((t.total_bytes / maxTableBytes) * 100));
            const heapShare = t.total_bytes > 0 ? (t.heap_bytes / t.total_bytes) * 100 : 100;
            const idxShare = t.total_bytes > 0 ? (t.index_bytes / t.total_bytes) * 100 : 0;
            const toastShare = Math.max(0, 100 - heapShare - idxShare);
            return (
              <div key={t.table_name} className="db-bar-row">
                <div className="db-bar-meta">
                  <span className="db-bar-name">{t.table_name}</span>
                  <span className="db-bar-stats">
                    <strong>{t.total_pretty}</strong> &middot; {t.live_rows} baris
                    {t.toast_bytes > 0 ? ` · TOAST ${t.toast_pretty}` : ""}
                  </span>
                </div>
                <div className="db-bar-track">
                  <div className="db-bar-fill" style={{ width: `${barWidth}%` }}>
                    <span style={{ width: `${heapShare}%`, background: "#0ea5e9" }} />
                    <span style={{ width: `${idxShare}%`, background: "#14b8a6" }} />
                    <span style={{ width: `${toastShare}%`, background: "#8b5cf6" }} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
