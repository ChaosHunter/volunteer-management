import { getDb, uid, logActivity, categoryColor } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { requireAuth, ok, bad } from '@/lib/api-helpers';

const EVENT_STATUSES = ['draft', 'open', 'ongoing', 'finished', 'cancelled'];

function validRange(start: unknown, end: unknown): boolean {
  const a = new Date(String(start ?? '')).getTime();
  const b = new Date(String(end ?? '')).getTime();
  return Number.isFinite(a) && Number.isFinite(b) && b > a;
}

export async function GET(req: Request) {
  const session = await getSession();
  const url = new URL(req.url);
  const q = (url.searchParams.get('q') || '').trim();
  const status = url.searchParams.get('status') || '';
  const category = url.searchParams.get('category') || '';
  const db = getDb();

  const where: string[] = [];
  const params: unknown[] = [];
  // Drafts are internal working copies and must not leak through the public API.
  if (!session) where.push("e.status != 'draft'");
  if (q) {
    where.push('(e.title LIKE ? OR e.location LIKE ? OR e.city LIKE ? OR e.category LIKE ? OR e.summary LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }
  if (status) {
    where.push('e.status = ?');
    params.push(status);
  }
  if (category) {
    where.push('e.category = ?');
    params.push(category);
  }

  const rows = db
    .prepare(
      `SELECT e.*,
              (SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id) AS registered_count,
              (SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id AND r.status IN ('approved','pending')) AS occupied_count,
              (SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id AND r.status='approved') AS approved_count,
              (SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id AND r.checked_in_at IS NOT NULL) AS checked_in_count,
              (SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id AND r.status='pending') AS pending_count
       FROM events e ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY e.start_at ASC`,
    )
    .all(...params);
  return ok({ events: rows });
}

export async function POST(req: Request) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const body = await req.json();
  const title = String(body.title || '').trim();
  if (!title) return bad('活动名称不能为空');
  if (!body.start_at || !body.end_at) return bad('请填写活动起止时间');
  if (!validRange(body.start_at, body.end_at)) return bad('结束时间必须晚于开始时间');
  const status = String(body.status ?? 'open');
  if (!EVENT_STATUSES.includes(status)) return bad('活动状态无效');

  const db = getDb();
  const id = uid('e');
  const category = body.category || '其他';
  db.prepare(
    `INSERT INTO events (id, title, summary, description, category, location, city, start_at, end_at, capacity, cover_color, status, requirements, organizer)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    title,
    body.summary ?? null,
    body.description ?? null,
    category,
    body.location ?? null,
    body.city ?? null,
    body.start_at,
    body.end_at,
    Math.max(0, Math.trunc(Number(body.capacity ?? 0) || 0)),
    body.cover_color || categoryColor(category),
    status,
    body.requirements ?? null,
    body.organizer ?? session.name,
  );
  logActivity(db, 'event', `发布活动 ${title}`, session.name);
  return ok({ id }, { status: 201 });
}
