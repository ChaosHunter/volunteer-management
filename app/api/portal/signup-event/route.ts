import { getDb, uid, logActivity } from '@/lib/db';
import { getSetting } from '@/lib/settings';
import { requireAuth, ok, bad } from '@/lib/api-helpers';
import { ensureOwnVolunteer } from '@/lib/volunteer';

export async function POST(req: Request) {
  const session = await requireAuth();
  if (!session) return bad('请先登录', 401);
  let body: { event_id?: string };
  try { body = await req.json(); } catch { return bad('请求格式错误'); }
  const eventId = String(body.event_id || '');
  if (!eventId) return bad('缺少活动');

  const db = getDb();
  const event = db.prepare('SELECT id, title, capacity, status FROM events WHERE id = ?').get(eventId) as
    | { id: string; title: string; capacity: number; status: string }
    | undefined;
  if (!event) return bad('未找到该活动', 404);
  if (event.status !== 'open' && event.status !== 'ongoing') return bad('该活动暂未开放报名');
  if (getSetting(db, 'allow_self_register', 'true') === 'false') {
    return bad('当前未开放自助报名，请联系组织者', 403);
  }

  const volunteer = ensureOwnVolunteer(db, { id: session.uid, name: session.name, email: session.email });
  if (volunteer.status === 'blacklisted') return bad('无法报名，请联系组织者', 403);
  if (volunteer.status === 'inactive') return bad('账号已停用，请联系组织者', 403);

  const existing = db
    .prepare('SELECT id, status FROM registrations WHERE event_id = ? AND volunteer_id = ?')
    .get(eventId, volunteer.id) as { id: string; status: string } | undefined;
  if (existing) {
    if (existing.status === 'cancelled') {
      db.prepare(
        `UPDATE registrations
         SET status = 'pending', checked_in_at = NULL, checked_out_at = NULL, hours = 0, note = NULL, created_at = datetime('now')
         WHERE id = ?`,
      ).run(existing.id);
      logActivity(db, 'registration', `${volunteer.name} 重新报名「${event.title}」`, volunteer.name);
      return ok({ id: existing.id, status: 'pending' }, { status: 201 });
    }
    if (existing.status === 'rejected') return bad('报名未通过，请联系组织者', 409);
    return bad('你已报名此活动', 409);
  }

  if (event.capacity > 0) {
    const c = db
      .prepare("SELECT COUNT(*) AS c FROM registrations WHERE event_id = ? AND status IN ('approved','pending')")
      .get(eventId) as { c: number };
    if (c.c >= event.capacity) return bad('名额已满', 409);
  }

  const id = uid('r');
  db.prepare("INSERT INTO registrations (id, event_id, volunteer_id, status) VALUES (?, ?, ?, 'pending')").run(id, eventId, volunteer.id);
  logActivity(db, 'registration', `${volunteer.name} 自助报名「${event.title}」`, volunteer.name);
  return ok({ id, status: 'pending' }, { status: 201 });
}
