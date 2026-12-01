import { getDb, uid, logActivity } from '@/lib/db';
import { requireAuth, ok, bad, readJson, isUniqueViolation } from '@/lib/api-helpers';
import { ensureOwnVolunteer, getOwnVolunteer } from '@/lib/volunteer';

type SignupOutcome = { error: string; status: number } | { id: string };

export async function POST(req: Request) {
  const session = await requireAuth();
  if (!session) return bad('请先登录', 401);
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');
  const eventId = String(body.event_id ?? '').trim();
  if (!eventId) return bad('缺少活动');

  const db = getDb();
  let outcome: SignupOutcome;
  try {
    outcome = db.transaction((): SignupOutcome => {
      const event = db.prepare('SELECT id, title, capacity, status FROM events WHERE id = ?').get(eventId) as
        | { id: string; title: string; capacity: number; status: string }
        | undefined;
      if (!event) return { error: '未找到该活动', status: 404 };
      if (event.status !== 'open' && event.status !== 'ongoing') return { error: '该活动不可报名', status: 400 };

      let volunteer = getOwnVolunteer(db, session.uid);
      if (volunteer?.status === 'blacklisted') return { error: '无法报名', status: 403 };

      const existing = volunteer
        ? (db
            .prepare('SELECT id, status FROM registrations WHERE event_id = ? AND volunteer_id = ?')
            .get(eventId, volunteer.id) as { id: string; status: string } | undefined)
        : undefined;
      if (existing && existing.status !== 'cancelled' && existing.status !== 'rejected') {
        return { error: '你已报名此活动', status: 409 };
      }

      if (event.capacity > 0) {
        const c = db
          .prepare("SELECT COUNT(*) AS c FROM registrations WHERE event_id = ? AND status IN ('approved','pending')")
          .get(eventId) as { c: number };
        if (c.c >= event.capacity) return { error: '名额已满', status: 409 };
      }

      if (!volunteer) {
        volunteer = ensureOwnVolunteer(db, { id: session.uid, name: session.name, email: session.email });
      }

      let registrationId: string;
      if (existing) {
        registrationId = existing.id;
        db.prepare(
          `UPDATE registrations
           SET status = 'pending', checked_in_at = NULL, checked_out_at = NULL, hours = 0,
               note = NULL, created_at = datetime('now')
           WHERE id = ?`,
        ).run(existing.id);
      } else {
        registrationId = uid('r');
        db.prepare("INSERT INTO registrations (id, event_id, volunteer_id, status) VALUES (?, ?, ?, 'pending')").run(
          registrationId,
          eventId,
          volunteer.id,
        );
      }
      logActivity(db, 'registration', `${volunteer.name} 自助报名「${event.title}」`, volunteer.name);
      return { id: registrationId };
    }).immediate();
  } catch (error) {
    if (isUniqueViolation(error)) return bad('你已报名此活动', 409);
    throw error;
  }

  if ('error' in outcome) return bad(outcome.error, outcome.status);
  return ok({ id: outcome.id, status: 'pending' }, { status: 201 });
}
