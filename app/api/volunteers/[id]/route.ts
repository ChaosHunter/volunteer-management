import { getDb, logActivity } from '@/lib/db';
import { requireAuth, ok, bad, readJson, isOneOf, optionalText, cleanText } from '@/lib/api-helpers';
import type { VolunteerStatus } from '@/lib/types';

const VOLUNTEER_STATUSES: readonly VolunteerStatus[] = ['active', 'inactive', 'pending', 'blacklisted'];

function safeJson(s: string): string[] {
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

function parseList(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((item): item is string => typeof item === 'string')
    .slice(0, 20)
    .map((s) => s.trim().slice(0, 50))
    .filter(Boolean);
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  const { id } = await params;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT v.*, COALESCE(SUM(h.hours),0) AS hours, COUNT(DISTINCT h.event_id) AS events_count
       FROM volunteers v LEFT JOIN hours_records h ON h.volunteer_id = v.id
       WHERE v.id = ? GROUP BY v.id`,
    )
    .get(id) as Record<string, unknown> | undefined;
  if (!row) return bad('未找到该志愿者', 404);
  if (session.role === 'volunteer' && row.user_id !== session.uid) return bad('无权查看', 403);
  return ok({ ...row, skills: safeJson(row.skills as string), interests: safeJson(row.interests as string) });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  const { id } = await params;
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');
  const db = getDb();

  const existing = db.prepare('SELECT * FROM volunteers WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return bad('未找到该志愿者', 404);

  const isAdmin = session.role === 'admin' || session.role === 'organizer';
  if (session.role === 'volunteer' && existing.user_id !== session.uid) return bad('无权修改', 403);
  if (!isAdmin && 'status' in body) return bad('无权修改志愿者状态', 403);

  const fields: string[] = [];
  const values: unknown[] = [];
  // volunteers may edit their own profile but not their status
  const scalar = ['gender', 'phone', 'email', 'city', 'org', 'title', 'note'];

  let nextName = existing.name as string;
  if ('name' in body) {
    const name = cleanText(body.name, 100);
    if (!name) return bad('姓名不能为空或过长');
    nextName = name;
    fields.push('name = ?');
    values.push(name);
  }
  const limits: Record<string, number> = {
    gender: 20,
    phone: 50,
    email: 254,
    city: 50,
    org: 100,
    title: 100,
    note: 2000,
  };
  for (const key of scalar) {
    if (!(key in body)) continue;
    const value = optionalText(body[key], limits[key] ?? 500);
    if (value === undefined) return bad('志愿者信息格式不正确');
    if (key === 'email' && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return bad('邮箱格式不正确');
    fields.push(`${key} = ?`);
    values.push(value);
  }
  if (isAdmin && 'status' in body) {
    if (!isOneOf(body.status, VOLUNTEER_STATUSES)) return bad('志愿者状态不正确');
    fields.push('status = ?');
    values.push(body.status);
  }
  if ('skills' in body) {
    if (!Array.isArray(body.skills)) return bad('技能格式不正确');
    fields.push('skills = ?');
    values.push(JSON.stringify(parseList(body.skills)));
  }
  if ('interests' in body) {
    if (!Array.isArray(body.interests)) return bad('兴趣格式不正确');
    fields.push('interests = ?');
    values.push(JSON.stringify(parseList(body.interests)));
  }
  if (fields.length === 0) return ok({ ok: true });
  fields.push("updated_at = datetime('now')");
  values.push(id);
  db.prepare(`UPDATE volunteers SET ${fields.join(', ')} WHERE id = ?`).run(...values);
  logActivity(db, 'volunteer', `更新志愿者 ${nextName}`, session.name);
  return ok({ ok: true });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role !== 'admin') return bad('需要管理员权限', 403);
  const { id } = await params;
  const db = getDb();
  const existing = db.prepare('SELECT name FROM volunteers WHERE id = ?').get(id) as { name: string } | undefined;
  if (!existing) return bad('未找到该志愿者', 404);
  db.transaction(() => {
    db.prepare('DELETE FROM volunteers WHERE id = ?').run(id);
    logActivity(db, 'volunteer', `删除志愿者 ${existing.name}`, session.name);
  }).immediate();
  return ok({ ok: true });
}
