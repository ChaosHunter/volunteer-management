import { getDb, logActivity } from '@/lib/db';
import { requireAuth, ok, bad } from '@/lib/api-helpers';
import { upsertCheckoutHours } from '@/lib/hours';
import { canManageEvent } from '@/lib/event-utils';
import { recordAuditLog, getClientIp } from '@/lib/audit';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const { id } = await params;
  const db = getDb();
  const reg = db
    .prepare(
      `SELECT r.event_id, r.volunteer_id, r.status, r.checked_in_at, r.checked_out_at,
              e.owner_user_id, e.title AS event_title, v.name AS volunteer_name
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
        checked_out_at: string | null;
        owner_user_id: string | null;
        event_title: string;
        volunteer_name: string;
      }
    | undefined;
  if (!reg) return bad('未找到该报名记录', 404);
  if (!canManageEvent(session, { owner_user_id: reg.owner_user_id })) return bad('无权操作他人活动', 403);
  if (reg.status === 'rejected' || reg.status === 'cancelled') return bad('该报名不可签退', 409);
  if (!reg.checked_in_at) return bad('请先签到');

  const now = new Date();
  const checkIn = new Date(reg.checked_in_at);
  const roundSetting = db.prepare("SELECT value FROM settings WHERE key = 'hours_round'").get() as
    | { value: string }
    | undefined;
  const step = Number(roundSetting?.value);
  const increment = step === 0.25 || step === 0.5 || step === 1 ? step : 0.5;
  let hours = (now.getTime() - checkIn.getTime()) / 3600000;
  hours = Math.max(0, Math.min(24, Math.round(hours / increment) * increment));
  if (hours === 0) hours = increment;

  const dateStr = checkIn.toISOString().slice(0, 10);

  db.transaction(() => {
    db.prepare("UPDATE registrations SET checked_out_at = ?, hours = ?, checkout_method = 'organizer_manual' WHERE id = ?").run(
      now.toISOString(),
      hours,
      id,
    );
    upsertCheckoutHours(db, {
      registrationId: id,
      volunteerId: reg.volunteer_id,
      eventId: reg.event_id,
      title: reg.event_title ?? '活动',
      hours,
      date: dateStr,
    });
    logActivity(
      db,
      'checkout',
      `${reg.volunteer_name} 在「${reg.event_title}」签退，计 ${hours} 时`,
      session.name,
    );
    recordAuditLog(db, {
      actorId: session.uid,
      actorRole: session.role,
      actorName: session.name,
      action: 'registration.manual_checkout',
      targetType: 'registration',
      targetId: id,
      ip: getClientIp(req),
      payload: { hours },
    });
  }).immediate();
  return ok({ ok: true, checked_out_at: now.toISOString(), hours });
}
