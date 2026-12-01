import { getDb, logActivity, categoryColor } from '@/lib/db';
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

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  const canManage = session?.role === 'admin' || session?.role === 'organizer';
  const db = getDb();
  const event = db
    .prepare(
      `SELECT e.*,
              (SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id) AS registered_count,
              (SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id AND r.status IN ('approved','pending')) AS occupied_count,
              (SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id AND r.status='approved') AS approved_count,
              (SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id AND r.checked_in_at IS NOT NULL) AS checked_in_count
       FROM events e WHERE e.id = ?`,
    )
    .get(id) as (Record<string, unknown> & { status: string }) | undefined;
  if (!event) return bad('未找到该活动', 404);
  if (!canManage && (event.status === 'draft' || event.status === 'cancelled')) return bad('未找到该活动', 404);
  return ok({ event });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const { id } = await params;
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');
  const db = getDb();
  const existing = db.prepare('SELECT * FROM events WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return bad('未找到该活动', 404);

  const fields: string[] = [];
  const values: unknown[] = [];

  let nextTitle = existing.title as string;
  if ('title' in body) {
    const title = cleanText(body.title, 200);
    if (!title) return bad('活动名称不能为空或过长');
    nextTitle = title;
    fields.push('title = ?');
    values.push(title);
  }

  const textFields: Array<[string, number]> = [
    ['summary', 500],
    ['description', 20000],
    ['location', 200],
    ['city', 50],
    ['requirements', 2000],
    ['organizer', 100],
    ['cover_color', 20],
  ];
  if ('category' in body) {
    const category = cleanText(body.category, 50);
    if (!category) return bad('活动分类不能为空或过长');
    fields.push('category = ?');
    values.push(category);
  }
  for (const [key, max] of textFields) {
    if (!(key in body)) continue;
    const value = optionalText(body[key], max);
    if (value === undefined) return bad('活动信息格式不正确');
    if (key === 'cover_color' && value && !isHexColor(value)) return bad('封面色格式不正确');
    fields.push(`${key} = ?`);
    values.push(value);
  }

  const nextStart = 'start_at' in body ? body.start_at : existing.start_at;
  const nextEnd = 'end_at' in body ? body.end_at : existing.end_at;
  if (!isDateTimeString(nextStart) || !isDateTimeString(nextEnd)) return bad('活动时间格式不正确');
  if (new Date(nextEnd).getTime() <= new Date(nextStart).getTime()) return bad('结束时间必须晚于开始时间');
  if ('start_at' in body) {
    fields.push('start_at = ?');
    values.push(nextStart);
  }
  if ('end_at' in body) {
    fields.push('end_at = ?');
    values.push(nextEnd);
  }

  if ('status' in body) {
    if (!isOneOf(body.status, EVENT_STATUSES)) return bad('活动状态不正确');
    fields.push('status = ?');
    values.push(body.status);
  }
  if ('capacity' in body) {
    const capacity = optionalInt(body.capacity, 0, 100000);
    if (capacity === undefined) return bad('名额必须是非负整数');
    fields.push('capacity = ?');
    values.push(capacity);
  }
  if ('category' in body && !('cover_color' in body)) {
    fields.push('cover_color = ?');
    values.push(categoryColor(String(body.category ?? '其他')));
  }

  if (fields.length === 0) return ok({ ok: true });
  fields.push("updated_at = datetime('now')");
  values.push(id);
  db.prepare(`UPDATE events SET ${fields.join(', ')} WHERE id = ?`).run(...values);
  logActivity(db, 'event', `更新活动 ${nextTitle}`, session.name);
  return ok({ ok: true });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role !== 'admin') return bad('需要管理员权限', 403);
  const { id } = await params;
  const db = getDb();
  const existing = db.prepare('SELECT title FROM events WHERE id = ?').get(id) as { title: string } | undefined;
  if (!existing) return bad('未找到该活动', 404);
  db.transaction(() => {
    db.prepare('UPDATE hours_records SET event_id = NULL, registration_id = NULL WHERE event_id = ?').run(id);
    db.prepare('DELETE FROM events WHERE id = ?').run(id);
    logActivity(db, 'event', `删除活动 ${existing.title}`, session.name);
  }).immediate();
  return ok({ ok: true });
}
