import { getDb, logActivity } from '@/lib/db';
import { requireAuth, ok, bad } from '@/lib/api-helpers';
import { upsertCheckoutHours } from '@/lib/hours';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const { id } = await params;
  const db = getDb();
  const reg = db.prepare('SELECT * FROM registrations WHERE id = ?').get(id) as
    | {
        event_id: string;
        volunteer_id: string;
        status: string;
        checked_in_at: string | null;
        checked_out_at: string | null;
      }
    | undefined;
  if (!reg) return bad('未找到该报名记录', 404);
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
  hours = Math.max(0, Math.min(24, Math.round(hours / increment) * increment)); // cap one shift at 24h
  if (hours === 0) hours = increment;

  const event = db.prepare('SELECT title FROM events WHERE id = ?').get(reg.event_id) as { title: string } | undefined;
  const volunteer = db.prepare('SELECT name FROM volunteers WHERE id = ?').get(reg.volunteer_id) as
    | { name: string }
    | undefined;
  const dateStr = checkIn.toISOString().slice(0, 10);

  db.transaction(() => {
    db.prepare('UPDATE registrations SET checked_out_at = ?, hours = ? WHERE id = ?').run(now.toISOString(), hours, id);
    upsertCheckoutHours(db, {
      registrationId: id,
      volunteerId: reg.volunteer_id,
      eventId: reg.event_id,
      title: event?.title ?? '活动',
      hours,
      date: dateStr,
    });
    logActivity(
      db,
      'checkout',
      `${volunteer?.name ?? '志愿者'} 在「${event?.title ?? ''}」签退，计 ${hours} 时`,
      session.name,
    );
  }).immediate();
  return ok({ ok: true, checked_out_at: now.toISOString(), hours });
}
