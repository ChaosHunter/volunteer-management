import { getDb, logActivity } from '@/lib/db';
import { requireAuth, ok, bad, readJson } from '@/lib/api-helpers';
import { canManageEvent } from '@/lib/event-utils';
import { upsertCheckoutHours } from '@/lib/hours';
import { computeScheduledHours } from '@/lib/allowance';
import { recordAuditLog, getClientIp } from '@/lib/audit';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const { id } = await params;
  const body = await readJson(req).catch(() => null);

  const db = getDb();
  const event = db
    .prepare('SELECT id, title, start_at, end_at, owner_user_id, checkin_required FROM events WHERE id = ?')
    .get(id) as
    | {
        id: string;
        title: string;
        start_at: string;
        end_at: string;
        owner_user_id: string | null;
        checkin_required: number;
      }
    | undefined;
  if (!event) return bad('未找到该活动', 404);
  if (!canManageEvent(session, event)) return bad('无权操作他人活动', 403);
  if (event.checkin_required === 1) {
    return bad('当前活动已开启强制签到，不可免打卡批量确认出勤', 409);
  }

  const defaultHours = computeScheduledHours(event.start_at, event.end_at) || 1;
  const confirmHours = body && body.hours !== undefined ? Number(body.hours) : defaultHours;
  if (!Number.isFinite(confirmHours) || confirmHours <= 0 || confirmHours > 24) {
    return bad('确认时长须在 0 到 24 小时之间');
  }

  const regs = db
    .prepare("SELECT id, volunteer_id, checked_in_at, checked_out_at, hours FROM registrations WHERE event_id = ? AND status = 'approved'")
    .all(id) as Array<{
    id: string;
    volunteer_id: string;
    checked_in_at: string | null;
    checked_out_at: string | null;
    hours: number;
  }>;

  const dateStr = event.start_at.slice(0, 10);
  let updated = 0;

  db.transaction(() => {
    for (const r of regs) {
      if (r.checked_out_at && r.hours > 0) continue;
      db.prepare(
        `UPDATE registrations
         SET checked_in_at = COALESCE(checked_in_at, ?),
             checked_out_at = COALESCE(checked_out_at, ?),
             hours = ?,
             checkin_method = COALESCE(checkin_method, 'batch_confirm'),
             checkout_method = COALESCE(checkout_method, 'batch_confirm')
         WHERE id = ?`,
      ).run(event.start_at, event.end_at, confirmHours, r.id);
      upsertCheckoutHours(db, {
        registrationId: r.id,
        volunteerId: r.volunteer_id,
        eventId: event.id,
        title: event.title,
        hours: confirmHours,
        date: dateStr,
      });
      updated++;
    }
    logActivity(db, 'checkin', `批量确认「${event.title}」${updated} 名参与者出勤（${confirmHours} 时）`, session.name);
    recordAuditLog(db, {
      actorId: session.uid,
      actorRole: session.role,
      actorName: session.name,
      action: 'event.batch_confirm_attendance',
      targetType: 'event',
      targetId: id,
      ip: getClientIp(req),
      payload: { updated, confirmHours },
    });
  }).immediate();

  return ok({ ok: true, confirmed_count: updated, hours: confirmHours });
}
