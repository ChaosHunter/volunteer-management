import { getDb, uid, logActivity, categoryColor } from '@/lib/db';
import { getSession } from '@/lib/auth';
import {
  requireAuth,
  ok,
  bad,
  readJson,
  isOneOf,
  isDateTimeString,
  optionalText,
  optionalInt,
  cleanText,
  isHexColor,
} from '@/lib/api-helpers';
import type { EventStatus } from '@/lib/types';

const EVENT_STATUSES: readonly EventStatus[] = ['draft', 'open', 'ongoing', 'finished', 'cancelled'];

export async function GET(req: Request) {
  const session = await getSession();
  const canManage = session?.role === 'admin' || session?.role === 'organizer';
  const url = new URL(req.url);
  const q = (url.searchParams.get('q') || '').trim();
  const status = url.searchParams.get('status') || '';
  const category = url.searchParams.get('category') || '';
  const db = getDb();

  const where: string[] = [];
  const params: unknown[] = [];
  if (!canManage) where.push("e.status IN ('open','ongoing','finished')");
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
              COALESCE(r.registered_count, 0) AS registered_count,
              COALESCE(r.occupied_count, 0) AS occupied_count,
              COALESCE(r.approved_count, 0) AS approved_count,
              COALESCE(r.checked_in_count, 0) AS checked_in_count,
              COALESCE(r.pending_count, 0) AS pending_count
       FROM events e
       LEFT JOIN (
         SELECT event_id,
                COUNT(*) AS registered_count,
                SUM(CASE WHEN status IN ('approved','pending') THEN 1 ELSE 0 END) AS occupied_count,
                SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved_count,
                SUM(CASE WHEN checked_in_at IS NOT NULL THEN 1 ELSE 0 END) AS checked_in_count,
                SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_count
         FROM registrations GROUP BY event_id
       ) r ON r.event_id = e.id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY e.start_at ASC`,
    )
    .all(...params);
  return ok({ events: rows });
}

export async function POST(req: Request) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');
  const title = cleanText(body.title, 200);
  if (!title) return bad('活动名称不能为空或过长');
  if (!isDateTimeString(body.start_at) || !isDateTimeString(body.end_at)) return bad('请填写活动起止时间');
  if (new Date(body.end_at).getTime() <= new Date(body.start_at).getTime()) return bad('结束时间必须晚于开始时间');

  const categoryText = optionalText(body.category, 50);
  const summary = optionalText(body.summary, 500);
  const description = optionalText(body.description, 20000);
  const location = optionalText(body.location, 200);
  const city = optionalText(body.city, 50);
  const requirements = optionalText(body.requirements, 2000);
  const organizer = optionalText(body.organizer, 100);
  const coverColor = optionalText(body.cover_color, 20);
  if ([categoryText, summary, description, location, city, requirements, organizer, coverColor].includes(undefined)) {
    return bad('活动信息格式不正确');
  }
  const category = categoryText ?? '其他';
  if (coverColor && !isHexColor(coverColor)) return bad('封面色格式不正确');
  const capacity = body.capacity === undefined ? 0 : optionalInt(body.capacity, 0, 100000);
  if (capacity === undefined) return bad('名额必须是非负整数');
  if ('status' in body && !isOneOf(body.status, EVENT_STATUSES)) return bad('活动状态不正确');

  const db = getDb();
  const id = uid('e');
  db.prepare(
    `INSERT INTO events (id, title, summary, description, category, location, city, start_at, end_at, capacity, cover_color, status, requirements, organizer)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    title,
    summary ?? null,
    description ?? null,
    category,
    location ?? null,
    city ?? null,
    body.start_at,
    body.end_at,
    capacity,
    coverColor || categoryColor(category),
    body.status ?? 'open',
    requirements ?? null,
    organizer ?? session.name,
  );
  logActivity(db, 'event', `发布活动 ${title}`, session.name);
  return ok({ id }, { status: 201 });
}
