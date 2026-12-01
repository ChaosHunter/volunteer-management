import { getDb, uid, logActivity } from '@/lib/db';
import { requireAuth, ok, bad, readJson, isOneOf, cleanText } from '@/lib/api-helpers';
import type { AnnouncementLevel } from '@/lib/types';

const LEVELS: readonly AnnouncementLevel[] = ['info', 'success', 'warning'];

export async function GET() {
  const session = await requireAuth();
  const db = getDb();
  const canManage = session?.role === 'admin' || session?.role === 'organizer';
  const rows = canManage
    ? db.prepare('SELECT * FROM announcements ORDER BY pinned DESC, created_at DESC').all()
    : db.prepare('SELECT * FROM announcements WHERE published = 1 ORDER BY pinned DESC, created_at DESC').all();
  return ok({ announcements: rows });
}

export async function POST(req: Request) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');
  const title = cleanText(body.title, 200);
  const content = cleanText(body.body, 10000);
  if (!title) return bad('标题不能为空或过长');
  if (!content) return bad('内容不能为空或过长');
  if ('level' in body && !isOneOf(body.level, LEVELS)) return bad('公告类型不正确');
  if ('pinned' in body && typeof body.pinned !== 'boolean') return bad('置顶参数不正确');

  const db = getDb();
  const id = uid('n');
  db.prepare('INSERT INTO announcements (id, title, body, level, pinned, published, author) VALUES (?, ?, ?, ?, ?, 1, ?)').run(
    id,
    title,
    content,
    body.level ?? 'info',
    body.pinned ? 1 : 0,
    session.name,
  );
  logActivity(db, 'announcement', `发布公告「${title}」`, session.name);
  return ok({ id }, { status: 201 });
}
