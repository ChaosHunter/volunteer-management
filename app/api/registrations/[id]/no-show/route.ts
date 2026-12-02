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
  const noShow = body && body.no_show === false ? 0 : 1;
  const reason = body && 'reason' in body ? optionalText(body.reason, 300) : null;
  if (reason === undefined) return bad('原因过长');

  const db = getDb();
  const reg = db
    .prepare(
      `SELECT r.id, r.status, r.checked_in_at, r.no_show, e.owner_user_id, e.title AS event_title, v.name AS volunteer_name
       FROM registrations r
       JOIN events e ON e.id = r.event_id
       JOIN volunteers v ON v.id = r.volunteer_id
       WHERE r.id = ?`,
    )
    .get(id) as
    | {
        id: string;
        status: string;
        checked_in_at: string | null;
        no_show: number;
        owner_user_id: string | null;
        event_title: string;
        volunteer_name: string;
      }
    | undefined;

  if (!reg) return bad('未找到该报名记录', 404);
  if (!canManageEvent(session, { owner_user_id: reg.owner_user_id })) return bad('无权操作他人活动', 403);
  if (noShow === 1 && reg.status !== 'approved') return bad('仅已通过的报名可标记爽约', 409);
  if (noShow === 1 && reg.checked_in_at) return bad('已签到的报名不可标记为爽约', 409);

  db.transaction(() => {
    if (noShow === 1) {
      db.prepare("UPDATE registrations SET no_show = 1, no_show_at = datetime('now') WHERE id = ?").run(id);
      logActivity(db, 'registration', `${reg.volunteer_name} 在「${reg.event_title}」被标记为缺勤爽约`, session.name);
      recordAuditLog(db, {
        actorId: session.uid,
        actorRole: session.role,
        actorName: session.name,
        action: 'registration.mark_no_show',
        targetType: 'registration',
        targetId: id,
        reason: reason ?? '已通过报名未到场签到',
        ip: getClientIp(req),
      });
    } else {
      db.prepare('UPDATE registrations SET no_show = 0, no_show_at = NULL WHERE id = ?').run(id);
      logActivity(db, 'registration', `撤销 ${reg.volunteer_name} 在「${reg.event_title}」的爽约标记`, session.name);
      recordAuditLog(db, {
        actorId: session.uid,
        actorRole: session.role,
        actorName: session.name,
        action: 'registration.revoke_no_show',
        targetType: 'registration',
        targetId: id,
        reason: reason ?? '人工核实后撤销爽约',
        ip: getClientIp(req),
      });
    }
  }).immediate();

  return ok({ ok: true, no_show: noShow });
}
