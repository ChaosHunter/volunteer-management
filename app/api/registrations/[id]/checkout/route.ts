import { getDb, uid, logActivity } from '@/lib/db';
import { requireAuth, ok, bad } from '@/lib/api-helpers';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const { id } = await params;
  const db = getDb();
  const reg = db.prepare('SELECT * FROM registrations WHERE id = ?').get(id) as
    | { event_id: string; volunteer_id: string; checked_in_at: string | null; checked_out_at: string | null }
    | undefined;
  if (!reg) return bad('未找到该报名记录', 404);
  if (!reg.checked_in_at) return bad('请先签到');

  const now = new Date();
  const checkIn = new Date(reg.checked_in_at);
  let hours = (now.getTime() - checkIn.getTime()) / 3600000;
  hours = Math.max(0, Math.round(hours * 2) / 2); // round to 0.5h
  if (hours === 0) hours = 0.5;

  db.prepare('UPDATE registrations SET checked_out_at = ?, hours = ? WHERE id = ?').run(now.toISOString(), hours, id);

  // avoid double-counting on re-checkout: remove any hours_record tied to this registration's event+day for this volunteer created at checkout
  const event = db.prepare('SELECT title FROM events WHERE id = ?').get(reg.event_id) as { title: string } | undefined;
  const volunteer = db.prepare('SELECT name FROM volunteers WHERE id = ?').get(reg.volunteer_id) as { name: string } | undefined;
  const dateStr = checkIn.toISOString().slice(0, 10);

  if (!reg.checked_out_at) {
    db.prepare(
      `INSERT INTO hours_records (id, volunteer_id, event_id, title, hours, date, type, note)
       VALUES (?, ?, ?, ?, ?, ?, '活动', NULL)`,
    ).run(uid('h'), reg.volunteer_id, reg.event_id, event?.title ?? '活动', hours, dateStr);
  } else {
    db.prepare(
      `UPDATE hours_records SET hours = ? WHERE volunteer_id = ? AND event_id = ? AND date = ? AND type = '活动'`,
    ).run(hours, reg.volunteer_id, reg.event_id, dateStr);
  }

  logActivity(db, 'checkout', `${volunteer?.name ?? '志愿者'} 在「${event?.title ?? ''}」签退，计 ${hours} 时`, session.name);
  return ok({ ok: true, checked_out_at: now.toISOString(), hours });
}
