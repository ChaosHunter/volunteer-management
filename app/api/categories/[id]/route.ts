import { getDb, logActivity } from '@/lib/db';
import { requireAuth, ok, bad, readJson, cleanText, isHexColor, optionalInt } from '@/lib/api-helpers';

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role !== 'admin') return bad('仅管理员可修改活动分类', 403);
  const { id } = await params;
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');

  const db = getDb();
  const existing = db.prepare('SELECT * FROM event_categories WHERE id = ?').get(id) as
    | { id: string; name: string }
    | undefined;
  if (!existing) return bad('未找到该分类', 404);

  const fields: string[] = [];
  const values: unknown[] = [];

  if ('name' in body) {
    const name = cleanText(body.name, 40);
    if (!name) return bad('分类名称不能为空或过长');
    fields.push('name = ?');
    values.push(name);
  }
  if ('color' in body) {
    const color = String(body.color ?? '').trim();
    if (!isHexColor(color)) return bad('颜色格式不正确');
    fields.push('color = ?');
    values.push(color);
  }
  if ('sort_order' in body) {
    const sortOrder = optionalInt(body.sort_order, 0, 10000);
    if (sortOrder === undefined) return bad('排序号不正确');
    fields.push('sort_order = ?');
    values.push(sortOrder);
  }
  if ('active' in body) {
    fields.push('active = ?');
    values.push(body.active ? 1 : 0);
  }
  if (fields.length === 0) return ok({ ok: true });
  values.push(id);

  db.prepare(`UPDATE event_categories SET ${fields.join(', ')} WHERE id = ?`).run(...values);
  logActivity(db, 'system', `更新活动分类「${existing.name}」`, session.name);
  return ok({ ok: true });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role !== 'admin') return bad('仅管理员可删除活动分类', 403);
  const { id } = await params;

  const db = getDb();
  const existing = db.prepare('SELECT name FROM event_categories WHERE id = ?').get(id) as { name: string } | undefined;
  if (!existing) return bad('未找到该分类', 404);

  db.prepare('DELETE FROM event_categories WHERE id = ?').run(id);
  logActivity(db, 'system', `删除活动分类「${existing.name}」`, session.name);
  return ok({ ok: true });
}
