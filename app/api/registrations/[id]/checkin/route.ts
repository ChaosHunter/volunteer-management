import { getDb, logActivity } from '@/lib/db';
import { requireAuth, ok, bad, readJson, optionalText } from '@/lib/api-helpers';
import { canManageEvent } from '@/lib/event-utils';
import { recordAuditLog, getClientIp } from '@/lib/audit';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const { id } = await params;

  const body = await readJson(req).catch(() => null);
  const reason = body && 'reason' in body ? optionalText(body.reason, 300) : null;

  const db = getDb();
  const reg = db
    .prepare(
      `SELECT r.event_id, r.volunteer_id, r.status, r.checked_in_at, e.owner_user_id, e.title AS event_title, v.name AS volunteer_name
       FROM registrations r
       JOIN events e ON e.id = r.event_id
       JOIN volunteers v ON v.id = r.volunteer_id
       WHERE r.id = ?`,
    )
    .get(id) as
    | {
        event_id: string;
        volunteer_id: string;
        status: string;
        checked_in_at: string | null;
        owner_user_id: string | null;
        event_title: string;
        volunteer_name: string;
      }
    | undefined;
  if (!reg) return bad('未找到该报名记录', 404);
  if (!canManageEvent(session, { owner_user_id: reg.owner_user_id })) return bad('无权操作他人活动', 403);
  if (reg.status === 'rejected' || reg.status === 'cancelled') return bad('该报名不可签到', 409);
  if (reg.checked_in_at) return ok({ ok: true, checked_in_at: reg.checked_in_at });

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(
      "UPDATE registrations SET checked_in_at = ?, status = 'approved', checkin_method = 'organizer_manual' WHERE id = ?",
    ).run(now, id);
    logActivity(db, 'checkin', `${reg.volunteer_name} 在「${reg.event_title}」签到（后台登记）`, session.name);
    recordAuditLog(db, {
      actorId: session.uid,
      actorRole: session.role,
      actorName: session.name,
      action: 'registration.manual_checkin',
      targetType: 'registration',
      targetId: id,
      reason: reason ?? '组织者后台补签/代签',
      ip: getClientIp(req),
    });
  }).immediate();
  return ok({ ok: true, checked_in_at: now });
}
