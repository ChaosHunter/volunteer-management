import { getDb, uid, logActivity } from '@/lib/db';
import { requireAuth, ok, bad } from '@/lib/api-helpers';

export async function GET(req: Request) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  const url = new URL(req.url);
  const eventId = url.searchParams.get('event_id') || '';
  const volunteerId = url.searchParams.get('volunteer_id') || '';
  const status = url.searchParams.get('status') || '';
  const db = getDb();

  const where: string[] = [];
  const params: unknown[] = [];
  if (eventId) {
    where.push('r.event_id = ?');
    params.push(eventId);
  }
  if (volunteerId) {
    where.push('r.volunteer_id = ?');
    params.push(volunteerId);
  }
  if (status) {
    where.push('r.status = ?');
    params.push(status);
  }
  if (session.role === 'volunteer') {
    const own = db.prepare('SELECT id FROM volunteers WHERE user_id = ?').get(session.uid) as { id: string } | undefined;
    where.push('r.volunteer_id = ?');
    params.push(own?.id ?? '__none__');
  }

  const rows = db
    .prepare(
      `SELECT r.*, v.name AS volunteer_name, v.phone AS volunteer_phone, v.city AS volunteer_city,
              e.title AS event_title, e.start_at AS event_start_at, e.location AS event_location
       FROM registrations r JOIN volunteers v ON v.id = r.volunteer_id JOIN events e ON e.id = r.event_id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY r.created_at DESC`,
    )
    .all(...params);
  return ok({ registrations: rows });
}

export async function POST(req: Request) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('请在志愿者前台报名', 403);
  const body = await req.json();
  const eventId = String(body.event_id || '');
  const volunteerId = String(body.volunteer_id || '');
  if (!eventId || !volunteerId) return bad('缺少活动或志愿者');

  const db = getDb();
  const event = db.prepare('SELECT id, title, capacity FROM events WHERE id = ?').get(eventId) as
    | { id: string; title: string; capacity: number }
    | undefined;
  if (!event) return bad('未找到该活动', 404);
  const volunteer = db.prepare('SELECT name FROM volunteers WHERE id = ?').get(volunteerId) as { name: string } | undefined;
  if (!volunteer) return bad('未找到该志愿者', 404);

  // capacity check for approved/auto-approved registrations
  if (event.capacity > 0) {
    const approved = db
      .prepare("SELECT COUNT(*) AS c FROM registrations WHERE event_id = ? AND status IN ('approved','pending')")
      .get(eventId) as { c: number };
    if (approved.c >= event.capacity) return bad('活动名额已满');
  }

  const existing = db.prepare('SELECT id FROM registrations WHERE event_id = ? AND volunteer_id = ?').get(eventId, volunteerId);
  if (existing) return bad('该志愿者已报名此活动');

  const id = uid('r');
  const autoApprove = body.status ?? 'approved';
  db.prepare('INSERT INTO registrations (id, event_id, volunteer_id, status, note) VALUES (?, ?, ?, ?, ?)').run(
    id,
    eventId,
    volunteerId,
    autoApprove,
    body.note ?? null,
  );
  logActivity(db, 'registration', `${volunteer.name} 报名「${event.title}」`, session.name);
  return ok({ id }, { status: 201 });
}
