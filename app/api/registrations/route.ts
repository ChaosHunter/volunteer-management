import { getDb, uid, logActivity } from '@/lib/db';
import { requireAuth, ok, bad, readJson, isOneOf, isUniqueViolation, optionalText } from '@/lib/api-helpers';
import type { RegStatus } from '@/lib/types';

const CREATE_STATUSES: readonly RegStatus[] = ['pending', 'approved'];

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
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');
  const eventId = String(body.event_id ?? '').trim();
  const volunteerId = String(body.volunteer_id ?? '').trim();
  if (!eventId || !volunteerId) return bad('缺少活动或志愿者');
  const status: RegStatus = 'status' in body ? (body.status as RegStatus) : 'approved';
  if (!isOneOf(status, CREATE_STATUSES)) return bad('报名状态不正确');
  const note = optionalText(body.note, 2000);
  if (note === undefined) return bad('备注过长');

  const db = getDb();
  let outcome: { error: string; status: number } | { id: string };
  try {
    outcome = db.transaction((): { error: string; status: number } | { id: string } => {
      const event = db.prepare('SELECT id, title, capacity, status FROM events WHERE id = ?').get(eventId) as
        | { id: string; title: string; capacity: number; status: string }
        | undefined;
      if (!event) return { error: '未找到该活动', status: 404 };
      if (event.status === 'cancelled' || event.status === 'finished') {
        return { error: '该活动不可报名', status: 400 };
      }
      const volunteer = db.prepare('SELECT name FROM volunteers WHERE id = ?').get(volunteerId) as
        | { name: string }
        | undefined;
      if (!volunteer) return { error: '未找到该志愿者', status: 404 };

      const existing = db
        .prepare('SELECT id, status FROM registrations WHERE event_id = ? AND volunteer_id = ?')
        .get(eventId, volunteerId) as { id: string; status: string } | undefined;
      if (existing && existing.status !== 'cancelled' && existing.status !== 'rejected') {
        return { error: '该志愿者已报名此活动', status: 409 };
      }

      if (event.capacity > 0) {
        const approved = db
          .prepare("SELECT COUNT(*) AS c FROM registrations WHERE event_id = ? AND status IN ('approved','pending')")
          .get(eventId) as { c: number };
        if (approved.c >= event.capacity) return { error: '活动名额已满', status: 409 };
      }

      let registrationId: string;
      if (existing) {
        registrationId = existing.id;
        db.prepare(
          `UPDATE registrations
           SET status = ?, checked_in_at = NULL, checked_out_at = NULL, hours = 0,
               note = ?, created_at = datetime('now')
           WHERE id = ?`,
        ).run(status, note ?? null, existing.id);
      } else {
        registrationId = uid('r');
        db.prepare('INSERT INTO registrations (id, event_id, volunteer_id, status, note) VALUES (?, ?, ?, ?, ?)').run(
          registrationId,
          eventId,
          volunteerId,
          status,
          note ?? null,
        );
      }
      logActivity(db, 'registration', `${volunteer.name} 报名「${event.title}」`, session.name);
      return { id: registrationId };
    }).immediate();
  } catch (error) {
    if (isUniqueViolation(error)) return bad('该志愿者已报名此活动', 409);
    throw error;
  }

  if ('error' in outcome) return bad(outcome.error, outcome.status);
  return ok({ id: outcome.id }, { status: 201 });
}
