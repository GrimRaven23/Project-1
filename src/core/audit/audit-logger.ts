/**
 * Append-only structured audit logger backed by the `audit_log` table.
 *
 * Records actor, timestamp, action, state differences, IP metadata and
 * correlation IDs. The table itself is append-only (UPDATE/DELETE neutered by
 * SQL rules — see migrations.ts), so audit history survives restarts and
 * cannot be rewritten by any code path.
 */

import { AuditLogEntry, UserRole } from "../domain/types";
import { query, withTransaction } from "../storage/connection";

interface AuditParams {
  caseId?: string;
  caseNumber?: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  resource: string;
  resourceId: string;
  previousState?: unknown;
  newState?: unknown;
  ipAddress?: string;
  correlationId?: string;
}

function rowToEntry(r: Record<string, any>): AuditLogEntry {
  return {
    id: r.id,
    caseId: r.case_id ?? undefined,
    caseNumber: r.case_number ?? undefined,
    actorId: r.actor_id,
    actorName: r.actor_name,
    actorRole: r.actor_role,
    action: r.action,
    resource: r.resource,
    resourceId: r.resource_id,
    previousState: r.previous_state ?? undefined,
    newState: r.new_state ?? undefined,
    ipAddress: r.ip_address ?? undefined,
    correlationId: r.correlation_id,
    timestamp: r.timestamp,
  };
}

export class AuditService {
  /** Writes an immutable audit event. Safe to call inside an open transaction. */
  static async logEvent(params: AuditParams): Promise<AuditLogEntry> {
    const entry: AuditLogEntry = {
      id: `AUD-${Date.now()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
      caseId: params.caseId,
      caseNumber: params.caseNumber,
      actorId: params.actorId,
      actorName: params.actorName,
      actorRole: params.actorRole,
      action: params.action,
      resource: params.resource,
      resourceId: params.resourceId,
      previousState: params.previousState ? JSON.parse(JSON.stringify(params.previousState)) : undefined,
      newState: params.newState ? JSON.parse(JSON.stringify(params.newState)) : undefined,
      ipAddress: params.ipAddress || "127.0.0.1",
      correlationId: params.correlationId || `corr-${Date.now()}`,
      timestamp: new Date().toISOString(),
    };

    await query(
      `INSERT INTO audit_log (id, case_id, case_number, actor_id, actor_name, actor_role, action,
                              resource, resource_id, previous_state, new_state, ip_address,
                              correlation_id, timestamp)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,$12,$13,$14)`,
      [
        entry.id, entry.caseId ?? null, entry.caseNumber ?? null, entry.actorId, entry.actorName,
        entry.actorRole, entry.action, entry.resource, entry.resourceId,
        entry.previousState !== undefined ? JSON.stringify(entry.previousState) : null,
        entry.newState !== undefined ? JSON.stringify(entry.newState) : null,
        entry.ipAddress ?? null, entry.correlationId, entry.timestamp,
      ]
    );
    return entry;
  }

  /** Reads audit events with filtering (newest first). */
  static async getLogs(filters?: {
    caseId?: string;
    resource?: string;
    actorId?: string;
    limit?: number;
  }): Promise<AuditLogEntry[]> {
    const where: string[] = [];
    const params: unknown[] = [];
    if (filters?.caseId) {
      params.push(filters.caseId);
      where.push(`case_id = $${params.length}`);
    }
    if (filters?.resource) {
      params.push(filters.resource);
      where.push(`resource = $${params.length}`);
    }
    if (filters?.actorId) {
      params.push(filters.actorId);
      where.push(`actor_id = $${params.length}`);
    }
    params.push(Math.min(filters?.limit || 100, 500));
    const sql =
      `SELECT * FROM audit_log` +
      (where.length ? ` WHERE ${where.join(" AND ")}` : "") +
      ` ORDER BY timestamp DESC, id DESC LIMIT $${params.length}`;
    const { rows } = await query(sql, params);
    return rows.map(rowToEntry);
  }
}

// Re-exported so transaction-aware callers can share one connection.
export { withTransaction };
