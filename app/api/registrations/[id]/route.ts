import { getDb, logActivity } from '@/lib/db';
import { requireAuth, ok, bad, readJson, isOneOf, optionalText } from '@/lib/api-helpers';
import { syncRegistrationHours } from '@/lib/hours';
import { canManageEvent } from '@/lib/event-utils';
import { checkSignupConflictsAndLimits, rejectOverlappingPendingRegistrations } from '@/lib/conflict';
import { recordAuditLog, getClientIp } from '@/lib/audit';
import type { RegStatus } from '@/lib/types';

const REG_STATUSES: readonly RegStatus[] = ['pending', 'approved', 'rejected', 'cancelled'];
const STATUS_LABEL: Record<RegStatus, string> = {
  pending: '待审核',
  approved: '审核通过',
  rejected: '已拒绝',
  cancelled: '已取消',
};

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const { id } = await params;
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');
  const db = getDb();

  let status: RegStatus | undefined;
  if ('status' in body) {
    if (!isOneOf(body.status, REG_STATUSES)) return bad('报名状态不正确');
    status = body.status;
  }
  const note = 'note' in body ? optionalText(body.note, 2000) : undefined;
  if (note === undefined && 'note' in body) return bad('备注过长');
  const rejectReason = 'reject_reason' in body ? optionalText(body.reject_reason, 500) : undefined;
  if (rejectReason === undefined && 'reject_reason' in body) return bad('拒绝原因过长');

  let hours: number | undefined;
  if ('hours' in body) {
    hours = Number(body.hours ?? 0);
    if (!Number.isFinite(hours) || hours < 0 || hours > 1000) return bad('时长必须在 0 到 1000 之间');
  }

  const outcome = db.transaction((): { error?: string; status?: number; autoRejected?: number } => {
    const existing = db
      .prepare(
        `SELECT r.*, e.owner_user_id, e.title AS event_title, e.start_at, e.end_at, e.capacity,
                v.name AS volunteer_name, v.status AS volunteer_status
         FROM registrations r
         JOIN events e ON e.id = r.event_id
         JOIN volunteers v ON v.id = r.volunteer_id
         WHERE r.id = ?`,
      )
      .get(id) as
      | {
          id: string;
          volunteer_id: string;
          event_id: string;
          status: RegStatus;
          checked_in_at: string | null;
          checked_out_at: string | null;
          owner_user_id: string | null;
          event_title: string;
          start_at: string;
          end_at: string;
          capacity: number;
          volunteer_name: string;
          volunteer_status: string;
        }
      | undefined;

    if (!existing) return { error: '未找到该报名记录', status: 404 };
    if (!canManageEvent(session, { owner_user_id: existing.owner_user_id })) {
      return { error: '无权操作他人活动的报名记录', status: 403 };
    }
    if (hours !== undefined && !existing.checked_out_at) {
      return { error: '请先签退再调整时长', status: 409 };
    }
    if (status && status !== 'approved' && existing.checked_in_at) {
      return { error: '已签到的报名不能改为该状态', status: 409 };
    }

    if (status === 'approved' && existing.status !== 'approved') {
      if (existing.capacity > 0) {
        const used = db
          .prepare(
            "SELECT COUNT(*) AS c FROM registrations WHERE event_id = ? AND id != ? AND status IN ('approved','pending')",
          )
          .get(existing.event_id, id) as { c: number };
        if (used.c >= existing.capacity) return { error: '活动名额已满', status: 409 };
      }
      const conflictCheck = checkSignupConflictsAndLimits(db, {
        volunteerId: existing.volunteer_id,
        volunteerStatus: existing.volunteer_status,
        event: {
          id: existing.event_id,
          title: existing.event_title,
          start_at: existing.start_at,
          end_at: existing.end_at,
        },
        targetStatus: 'approved',
        enforceNoShowLimit: false,
      });
      if (!conflictCheck.ok) {
        return { error: conflictCheck.error, status: conflictCheck.status };
      }
    }

    const fields: string[] = [];
    const values: unknown[] = [];
    if (status) {
      fields.push('status = ?');
      values.push(status);
    }
    if ('note' in body) {
      fields.push('note = ?');
      values.push(note ?? null);
    }
    if ('reject_reason' in body) {
      fields.push('reject_reason = ?');
      values.push(rejectReason ?? null);
    }
    if (hours !== undefined) {
      fields.push('hours = ?');
      values.push(hours);
    }
    if (fields.length === 0) return { autoRejected: 0 };
    values.push(id);

    db.prepare(`UPDATE registrations SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    if (hours !== undefined) syncRegistrationHours(db, id, hours);

    let autoRejected = 0;
    if (status === 'approved' && existing.status !== 'approved') {
      const rejected = rejectOverlappingPendingRegistrations(db, {
        volunteerId: existing.volunteer_id,
        volunteerName: existing.volunteer_name,
        approvedEvent: {
          id: existing.event_id,
          title: existing.event_title,
          start_at: existing.start_at,
          end_at: existing.end_at,
        },
        approvedRegId: id,
        actorId: session.uid,
        actorRole: session.role,
        actorName: session.name,
      });
      autoRejected = rejected.length;
    }

    if (status) {
      logActivity(
        db,
        'registration',
        `${existing.volunteer_name} 报名「${existing.event_title}」${STATUS_LABEL[status]}`,
        session.name,
      );
      recordAuditLog(db, {
        actorId: session.uid,
        actorRole: session.role,
        actorName: session.name,
        action: `registration.${status}`,
        targetType: 'registration',
        targetId: id,
        reason: rejectReason ?? null,
        ip: getClientIp(req),
        payload: { autoRejected },
      });
    }
    return { autoRejected };
  }).immediate();

  if (outcome.error) return bad(outcome.error, outcome.status ?? 409);
  return ok({ ok: true, auto_rejected_conflicts: outcome.autoRejected ?? 0 });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const { id } = await params;
  const db = getDb();
  const existing = db
    .prepare(
      `SELECT r.id, r.checked_in_at, v.name AS volunteer_name, e.title AS event_title, e.owner_user_id
       FROM registrations r JOIN volunteers v ON v.id = r.volunteer_id JOIN events e ON e.id = r.event_id
       WHERE r.id = ?`,
    )
    .get(id) as
    | { id: string; checked_in_at: string | null; volunteer_name: string; event_title: string; owner_user_id: string | null }
    | undefined;
  if (!existing) return bad('未找到该报名记录', 404);
  if (!canManageEvent(session, { owner_user_id: existing.owner_user_id })) return bad('无权删除他人活动报名', 403);
  if (existing.checked_in_at) return bad('已签到的报名不能直接删除，请先处理时长记录', 409);
  db.transaction(() => {
    db.prepare('DELETE FROM registrations WHERE id = ?').run(id);
    logActivity(db, 'registration', `删除 ${existing.volunteer_name} 的报名「${existing.event_title}」`, session.name);
    recordAuditLog(db, {
      actorId: session.uid,
      actorRole: session.role,
      actorName: session.name,
      action: 'registration.delete',
      targetType: 'registration',
      targetId: id,
      ip: getClientIp(req),
    });
  }).immediate();
  return ok({ ok: true });
}
