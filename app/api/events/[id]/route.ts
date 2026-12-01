import { getDb, logActivity, categoryColor } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { requireAuth, ok, bad } from '@/lib/api-helpers';

const EVENT_STATUSES = ['draft', 'open', 'ongoing', 'finished', 'cancelled'];

function validRange(start: unknown, end: unknown): boolean {
  const a = new Date(String(start ?? '')).getTime();
  const b = new Date(String(end ?? '')).getTime();
  return Number.isFinite(a) && Number.isFinite(b) && b > a;
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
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
    .get(id) as Record<string, unknown> | undefined;
  if (!event || (!session && event.status === 'draft')) return bad('未找到该活动', 404);
  return ok({ event });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const { id } = await params;
  const body = await req.json();
  const db = getDb();
  const existing = db.prepare('SELECT * FROM events WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return bad('未找到该活动', 404);

  if ('title' in body && !String(body.title ?? '').trim()) return bad('活动名称不能为空');
  if ('status' in body && !EVENT_STATUSES.includes(String(body.status))) return bad('活动状态无效');
  const nextStart = 'start_at' in body ? body.start_at : existing.start_at;
  const nextEnd = 'end_at' in body ? body.end_at : existing.end_at;
  if (!validRange(nextStart, nextEnd)) return bad('结束时间必须晚于开始时间');

  const fields: string[] = [];
  const values: unknown[] = [];
  const scalar = ['title', 'summary', 'description', 'category', 'location', 'city', 'start_at', 'end_at', 'status', 'requirements', 'organizer'];
  for (const key of scalar) {
    if (key in body) {
      fields.push(`${key} = ?`);
      values.push(body[key] ?? null);
    }
  }
  if ('capacity' in body) {
    fields.push('capacity = ?');
    values.push(Math.max(0, Math.trunc(Number(body.capacity ?? 0) || 0)));
  }
  if ('category' in body && !('cover_color' in body)) {
    fields.push('cover_color = ?');
    values.push(categoryColor(String(body.category || '其他')));
  }
  if (fields.length === 0) return ok({ ok: true });
  fields.push("updated_at = datetime('now')");
  values.push(id);
  db.prepare(`UPDATE events SET ${fields.join(', ')} WHERE id = ?`).run(...values);
  logActivity(db, 'event', `更新活动 ${body.title ?? existing.title}`, session.name);
  return ok({ ok: true });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role !== 'admin') return bad('需要管理员权限', 403);
  const { id } = await params;
  const db = getDb();
  const existing = db.prepare('SELECT title FROM events WHERE id = ?').get(id) as { title: string } | undefined;
  db.prepare('UPDATE hours_records SET event_id = NULL WHERE event_id = ?').run(id);
  db.prepare('DELETE FROM events WHERE id = ?').run(id);
  if (existing) logActivity(db, 'event', `删除活动 ${existing.title}`, session.name);
  return ok({ ok: true });
}
