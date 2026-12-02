import { getDb, uid, logActivity } from '@/lib/db';
import { requireAuth, ok, bad, readJson, cleanText, isHexColor, optionalInt } from '@/lib/api-helpers';
import { recordAuditLog, getClientIp } from '@/lib/audit';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const includeInactive = url.searchParams.get('all') === '1';
  const db = getDb();
  const rows = includeInactive
    ? db.prepare('SELECT * FROM event_categories ORDER BY sort_order ASC, created_at ASC').all()
    : db.prepare('SELECT * FROM event_categories WHERE active = 1 ORDER BY sort_order ASC, created_at ASC').all();
  return ok({ categories: rows });
}

export async function POST(req: Request) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role !== 'admin') return bad('仅管理员可新增活动分类', 403);
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');

  const name = cleanText(body.name, 40);
  if (!name) return bad('分类名称不能为空或过长');
  const color = typeof body.color === 'string' && body.color.trim() ? body.color.trim() : '#1b6c80';
  if (!isHexColor(color)) return bad('颜色格式不正确');
  const sortOrder = body.sort_order === undefined ? 50 : optionalInt(body.sort_order, 0, 10000);
  if (sortOrder === undefined) return bad('排序号须为非负整数');

  const db = getDb();
  const exists = db.prepare('SELECT id FROM event_categories WHERE name = ?').get(name);
  if (exists) return bad('该分类名称已存在', 409);

  const id = uid('cat');
  db.transaction(() => {
    db.prepare('INSERT INTO event_categories (id, name, color, sort_order, active) VALUES (?, ?, ?, ?, 1)').run(
      id,
      name,
      color,
      sortOrder,
    );
    logActivity(db, 'system', `新增活动分类「${name}」`, session.name);
    recordAuditLog(db, {
      actorId: session.uid,
      actorRole: session.role,
      actorName: session.name,
      action: 'category.create',
      targetType: 'category',
      targetId: id,
      ip: getClientIp(req),
      payload: { name, color, sortOrder },
    });
  }).immediate();

  return ok({ id }, { status: 201 });
}
