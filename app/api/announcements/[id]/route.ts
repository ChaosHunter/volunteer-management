import { getDb, logActivity } from '@/lib/db';
import { requireAuth, ok, bad } from '@/lib/api-helpers';

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const { id } = await params;
  const body = await req.json();
  const db = getDb();

  const fields: string[] = [];
  const values: unknown[] = [];
  for (const key of ['title', 'body', 'level']) {
    if (key in body) {
      fields.push(`${key} = ?`);
      values.push(body[key]);
    }
  }
  if ('pinned' in body) {
    fields.push('pinned = ?');
    values.push(body.pinned ? 1 : 0);
  }
  if ('published' in body) {
    fields.push('published = ?');
    values.push(body.published ? 1 : 0);
  }
  if (fields.length === 0) return ok({ ok: true });
  values.push(id);
  db.prepare(`UPDATE announcements SET ${fields.join(', ')} WHERE id = ?`).run(...values);
  logActivity(db, 'announcement', `更新公告`, session.name);
  return ok({ ok: true });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role !== 'admin') return bad('需要管理员权限', 403);
  const { id } = await params;
  const db = getDb();
  db.prepare('DELETE FROM announcements WHERE id = ?').run(id);
  logActivity(db, 'announcement', '删除公告', session.name);
  return ok({ ok: true });
}
