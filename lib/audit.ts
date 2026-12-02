import type Database from 'better-sqlite3';
import { uid } from './db';

export interface AuditInput {
  actorId: string | null;
  actorRole: string | null;
  actorName: string | null;
  action: string;
  targetType: string;
  targetId: string;
  reason?: string | null;
  ip?: string | null;
  payload?: unknown;
}

export function getClientIp(req?: Request): string | null {
  if (!req) return null;
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0]?.trim().slice(0, 64) || null;
  return req.headers.get('x-real-ip')?.trim().slice(0, 64) || null;
}

export function recordAuditLog(db: Database.Database, input: AuditInput): void {
  const payloadJson = input.payload !== undefined ? JSON.stringify(input.payload) : null;
  db.prepare(
    `INSERT INTO audit_logs (id, actor_id, actor_role, actor_name, action, target_type, target_id, reason, ip, payload_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    uid('al'),
    input.actorId,
    input.actorRole,
    input.actorName,
    input.action,
    input.targetType,
    input.targetId,
    input.reason ?? null,
    input.ip ?? null,
    payloadJson,
  );
}
