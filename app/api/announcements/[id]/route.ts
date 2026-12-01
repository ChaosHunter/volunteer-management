import { getDb, logActivity } from '@/lib/db';
import { requireAuth, ok, bad, readJson, isOneOf, cleanText } from '@/lib/api-helpers';
import type { AnnouncementLevel } from '@/lib/types';

const LEVELS: readonly AnnouncementLevel[] = ['info', 'success', 'warning'];

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const { id } = await params;
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');
  const db = getDb();

  const existing = db.prepare('SELECT id FROM announcements WHERE id = ?').get(id);
  if (!existing) return bad('未找到该公告', 404);

  const fields: string[] = [];
  const values: unknown[] = [];
  if ('title' in body) {
    const title = cleanText(body.title, 200);
    if (!title) return bad('标题不能为空或过长');
    fields.push('title = ?');
    values.push(title);
  }
  if ('body' in body) {
    const content = cleanText(body.body, 10000);
    if (!content) return bad('内容不能为空或过长');
    fields.push('body = ?');
    values.push(content);
  }
  if ('level' in body) {
    if (!isOneOf(body.level, LEVELS)) return bad('公告类型不正确');
    fields.push('level = ?');
    values.push(body.level);
  }
  if ('pinned' in body) {
    if (typeof body.pinned !== 'boolean') return bad('置顶参数不正确');
    fields.push('pinned = ?');
    values.push(body.pinned ? 1 : 0);
  }
  if ('published' in body) {
    if (typeof body.published !== 'boolean') return bad('发布参数不正确');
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
  const existing = db.prepare('SELECT title FROM announcements WHERE id = ?').get(id) as { title: string } | undefined;
  if (!existing) return bad('未找到该公告', 404);
  db.prepare('DELETE FROM announcements WHERE id = ?').run(id);
  logActivity(db, 'announcement', `删除公告「${existing.title}」`, session.name);
  return ok({ ok: true });
}
