import { getDb, logActivity } from '@/lib/db';
import { requireAuth, ok, bad } from '@/lib/api-helpers';

function safeJson(s: string): string[] {
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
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
  if (session.role === 'volunteer' && row.user_id !== session.uid && row.id !== session.uid) return bad('无权查看', 403);
  return ok({ ...row, skills: safeJson(row.skills as string), interests: safeJson(row.interests as string) });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  const { id } = await params;
  const body = await req.json();
  const db = getDb();

  const existing = db.prepare('SELECT * FROM volunteers WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return bad('未找到该志愿者', 404);

  const isAdmin = session.role === 'admin' || session.role === 'organizer';
  if (session.role === 'volunteer' && existing.user_id !== session.uid) return bad('无权修改', 403);

  const fields: string[] = [];
  const values: unknown[] = [];
  // volunteers may edit their own profile but not their status
  const scalar = isAdmin
    ? ['name', 'gender', 'phone', 'email', 'city', 'org', 'title', 'status', 'note']
    : ['name', 'gender', 'phone', 'email', 'city', 'org', 'title', 'note'];
  for (const key of scalar) {
    if (key in body) {
      fields.push(`${key} = ?`);
      values.push(body[key] ?? null);
    }
  }
  if ('skills' in body) {
    fields.push('skills = ?');
    values.push(JSON.stringify(Array.isArray(body.skills) ? body.skills : []));
  }
  if ('interests' in body) {
    fields.push('interests = ?');
    values.push(JSON.stringify(Array.isArray(body.interests) ? body.interests : []));
  }
  if (fields.length === 0) return ok({ ok: true });
  fields.push("updated_at = datetime('now')");
  values.push(id);
  db.prepare(`UPDATE volunteers SET ${fields.join(', ')} WHERE id = ?`).run(...values);
  logActivity(db, 'volunteer', `更新志愿者 ${body.name ?? existing.name}`, session.name);
  return ok({ ok: true });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role !== 'admin') return bad('需要管理员权限', 403);
  const { id } = await params;
  const db = getDb();
  const existing = db.prepare('SELECT name FROM volunteers WHERE id = ?').get(id) as { name: string } | undefined;
  db.prepare('DELETE FROM volunteers WHERE id = ?').run(id);
  if (existing) logActivity(db, 'volunteer', `删除志愿者 ${existing.name}`, session.name);
  return ok({ ok: true });
}
