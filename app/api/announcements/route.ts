import { getDb, uid, logActivity } from '@/lib/db';
import { requireAuth, ok, bad } from '@/lib/api-helpers';

export async function GET() {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM announcements ORDER BY pinned DESC, created_at DESC')
    .all();
  return ok({ announcements: rows });
}

export async function POST(req: Request) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const body = await req.json();
  const title = String(body.title || '').trim();
  const content = String(body.body || '').trim();
  if (!title) return bad('标题不能为空');
  if (!content) return bad('内容不能为空');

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
