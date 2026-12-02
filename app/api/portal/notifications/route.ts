import { getDb } from '@/lib/db';
import { requireAuth, ok, bad, readJson, optionalInt } from '@/lib/api-helpers';
import { ensureOwnVolunteer } from '@/lib/volunteer';
import { syncUpcomingEventReminders } from '@/lib/notify';

export async function GET() {
  const session = await requireAuth();
  if (!session) return bad('请先登录', 401);

  const db = getDb();
  const vol = ensureOwnVolunteer(db, { id: session.uid, name: session.name, email: session.email });
  syncUpcomingEventReminders(db, session.uid);

  const notifications = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
    .all(session.uid);
  const row = db.prepare('SELECT reminder_hours_before FROM volunteers WHERE id = ?').get(vol.id) as
    | { reminder_hours_before: number }
    | undefined;

  return ok({
    notifications,
    reminder_hours_before: row?.reminder_hours_before ?? 24,
  });
}

export async function POST(req: Request) {
  const session = await requireAuth();
  if (!session) return bad('请先登录', 401);
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');

  const db = getDb();
  if (body.mark_all_read === true) {
    db.prepare("UPDATE notifications SET read_at = datetime('now') WHERE user_id = ? AND read_at IS NULL").run(
      session.uid,
    );
  } else if (typeof body.notification_id === 'string' && body.notification_id.trim()) {
    db.prepare("UPDATE notifications SET read_at = datetime('now') WHERE id = ? AND user_id = ?").run(
      body.notification_id.trim(),
      session.uid,
    );
  }

  if ('reminder_hours_before' in body) {
    const hrs = optionalInt(body.reminder_hours_before, 0, 168);
    if (hrs === undefined) return bad('提前提醒小时数须在 0–168 之间');
    const vol = ensureOwnVolunteer(db, { id: session.uid, name: session.name, email: session.email });
    db.prepare('UPDATE volunteers SET reminder_hours_before = ? WHERE id = ?').run(hrs, vol.id);
    syncUpcomingEventReminders(db, session.uid);
  }

  return ok({ ok: true });
}
