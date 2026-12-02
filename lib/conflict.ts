import type Database from 'better-sqlite3';
import { logActivity } from './db';
import { recordAuditLog } from './audit';
import { getBoolSetting, getIntSetting } from './settings';

export interface ConflictEventInfo {
  id: string;
  title: string;
  start_at: string;
  end_at: string;
  require_kyc?: number;
}

export interface OverlappingRegRow {
  id: string;
  event_id: string;
  status: 'pending' | 'approved';
  event_title: string;
  start_at: string;
  end_at: string;
}

function isTimeOverlapping(
  startA: number,
  endA: number,
  startB: number,
  endB: number,
  bufferMs: number,
): boolean {
  return startA - bufferMs < endB && endA + bufferMs > startB;
}

export function findOverlappingRegistrations(
  db: Database.Database,
  volunteerId: string,
  targetStartAt: string,
  targetEndAt: string,
  bufferMinutes: number,
  excludeEventId?: string,
): OverlappingRegRow[] {
  const startMs = Date.parse(targetStartAt);
  const endMs = Date.parse(targetEndAt);
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return [];
  const bufferMs = Math.max(0, bufferMinutes) * 60_000;

  const rows = db
    .prepare(
      `SELECT r.id, r.event_id, r.status, e.title AS event_title, e.start_at, e.end_at
       FROM registrations r
       JOIN events e ON e.id = r.event_id
       WHERE r.volunteer_id = ?
         AND r.status IN ('approved', 'pending')
         AND e.status NOT IN ('cancelled', 'rejected', 'draft')
         ${excludeEventId ? 'AND r.event_id != ?' : ''}`,
    )
    .all(...(excludeEventId ? [volunteerId, excludeEventId] : [volunteerId])) as OverlappingRegRow[];

  return rows.filter((r) => {
    const rs = Date.parse(r.start_at);
    const re = Date.parse(r.end_at);
    if (Number.isNaN(rs) || Number.isNaN(re)) return false;
    return isTimeOverlapping(startMs, endMs, rs, re, bufferMs);
  });
}

export function getRecentNoShowCount(db: Database.Database, volunteerId: string): number {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS c FROM registrations
       WHERE volunteer_id = ? AND no_show = 1 AND datetime(no_show_at) >= datetime('now', '-90 days')`,
    )
    .get(volunteerId) as { c: number };
  return row.c ?? 0;
}

export function checkSignupConflictsAndLimits(
  db: Database.Database,
  params: {
    volunteerId: string;
    volunteerStatus: string;
    userId?: string | null;
    event: ConflictEventInfo;
    targetStatus?: 'pending' | 'approved';
    enforceNoShowLimit?: boolean;
    enforceKycGate?: boolean;
  },
): { ok: true } | { ok: false; error: string; status: number } {
  const {
    volunteerId,
    volunteerStatus,
    userId,
    event,
    targetStatus = 'pending',
    enforceNoShowLimit = true,
    enforceKycGate = true,
  } = params;

  if (volunteerStatus === 'blacklisted') {
    return { ok: false, error: '当前账号已被限制报名', status: 403 };
  }
  if (volunteerStatus === 'inactive') {
    return { ok: false, error: '当前账号已停用，无法报名', status: 403 };
  }

  const requireActiveForSignup = getBoolSetting(db, 'require_active_volunteer_for_signup', false);
  if (requireActiveForSignup && volunteerStatus === 'pending') {
    return { ok: false, error: '当前平台开启了准入审核，请等待成员档案审核通过后再报名活动', status: 403 };
  }

  if (enforceKycGate) {
    const globalRequireKyc = getBoolSetting(db, 'require_kyc_for_signup', false);
    if (globalRequireKyc || event.require_kyc === 1) {
      const userRow = userId
        ? (db.prepare('SELECT kyc_status FROM users WHERE id = ?').get(userId) as { kyc_status: string } | undefined)
        : (db
            .prepare('SELECT u.kyc_status FROM volunteers v JOIN users u ON u.id = v.user_id WHERE v.id = ?')
            .get(volunteerId) as { kyc_status: string } | undefined);
      if (userRow?.kyc_status !== 'verified') {
        return {
          ok: false,
          error: '本活动（或平台）要求先完成实名与人脸核验，请前往「我的空间」完成实名认证后再报名',
          status: 403,
        };
      }
    }
  }

  if (enforceNoShowLimit) {
    const maxNoShow = getIntSetting(db, 'max_no_show_90d', 3, 0, 20);
    if (maxNoShow > 0) {
      const noShowCount = getRecentNoShowCount(db, volunteerId);
      if (noShowCount >= maxNoShow) {
        return {
          ok: false,
          error: `近 90 天内已累计爽约 ${noShowCount} 次（上限 ${maxNoShow} 次），自助报名暂时受限，请联系管理员恢复信用`,
          status: 403,
        };
      }
    }
  }

  const bufferMinutes = getIntSetting(db, 'conflict_buffer_minutes', 30, 0, 240);
  const maxPendingOverlap = getIntSetting(db, 'max_overlapping_pending', 3, 1, 10);

  const overlaps = findOverlappingRegistrations(
    db,
    volunteerId,
    event.start_at,
    event.end_at,
    bufferMinutes,
    event.id,
  );

  const approvedConflicts = overlaps.filter((r) => r.status === 'approved');
  if (approvedConflicts.length > 0) {
    const conflict = approvedConflicts[0];
    return {
      ok: false,
      error: `时间冲突：你已通过「${conflict.event_title}」（含前后 ${bufferMinutes} 分钟缓冲），同一时段不可同时参加多个活动`,
      status: 409,
    };
  }

  if (targetStatus === 'pending') {
    const pendingConflicts = overlaps.filter((r) => r.status === 'pending');
    if (pendingConflicts.length >= maxPendingOverlap) {
      return {
        ok: false,
        error: `同一时间段最多同时保留 ${maxPendingOverlap} 个待审核报名，请先取消或等待现有报名审核结果`,
        status: 409,
      };
    }
  }

  return { ok: true };
}

/**
 * When a registration is approved, automatically reject any other overlapping
 * pending registrations for the same participant so slots on competing events are released immediately.
 */
export function rejectOverlappingPendingRegistrations(
  db: Database.Database,
  params: {
    volunteerId: string;
    volunteerName: string;
    approvedEvent: ConflictEventInfo;
    approvedRegId: string;
    actorId: string | null;
    actorRole: string | null;
    actorName: string;
  },
): OverlappingRegRow[] {
  const bufferMinutes = getIntSetting(db, 'conflict_buffer_minutes', 30, 0, 240);
  const overlaps = findOverlappingRegistrations(
    db,
    params.volunteerId,
    params.approvedEvent.start_at,
    params.approvedEvent.end_at,
    bufferMinutes,
    params.approvedEvent.id,
  ).filter((r) => r.status === 'pending' && r.id !== params.approvedRegId);

  if (overlaps.length === 0) return [];

  const reason = `因已通过同时段活动「${params.approvedEvent.title}」，系统自动取消该待审核报名`;
  const update = db.prepare("UPDATE registrations SET status = 'rejected', reject_reason = ? WHERE id = ?");

  for (const row of overlaps) {
    update.run(reason, row.id);
    logActivity(
      db,
      'registration',
      `${params.volunteerName} 已通过「${params.approvedEvent.title}」，冲突待审报名「${row.event_title}」自动失效`,
      params.actorName,
    );
    recordAuditLog(db, {
      actorId: params.actorId,
      actorRole: params.actorRole,
      actorName: params.actorName,
      action: 'registration.auto_reject_conflict',
      targetType: 'registration',
      targetId: row.id,
      reason,
      payload: { approved_reg_id: params.approvedRegId, approved_event_id: params.approvedEvent.id },
    });
  }

  return overlaps;
}
