import type { PoolClient } from "pg";
import { query } from "./db";

export interface AuditEntry {
  actorType: "CUSTOMER" | "STAFF" | "SYSTEM";
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  beforeState?: Record<string, unknown> | null;
  afterState?: Record<string, unknown> | null;
  ip?: string | null;
  requestId?: string | null;
}

export async function writeAuditLog(
  entry: AuditEntry,
  client?: PoolClient
): Promise<void> {
  const sql = `
    INSERT INTO audit_logs (
      actor_type, actor_id, action, entity_type, entity_id,
      before_state, after_state, ip, request_id
    ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::inet, $9::uuid)
  `;
  const params = [
    entry.actorType,
    entry.actorId ?? null,
    entry.action,
    entry.entityType,
    entry.entityId ?? null,
    entry.beforeState ? JSON.stringify(entry.beforeState) : null,
    entry.afterState ? JSON.stringify(entry.afterState) : null,
    entry.ip ?? null,
    entry.requestId ?? null,
  ];
  if (client) {
    await client.query(sql, params);
    return;
  }
  await query(sql, params);
}
