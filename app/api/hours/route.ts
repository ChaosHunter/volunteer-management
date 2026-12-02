import { getDb, uid, logActivity } from '@/lib/db';
import { requireAuth, ok, bad, readJson, isOneOf, isDateString, cleanText, optionalText } from '@/lib/api-helpers';

const HOURS_TYPES = ['活动', '培训', '其他'] as const;

export async function GET(req: Request) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  const url = new URL(req.url);
  const volunteerId = url.searchParams.get('volunteer_id') || '';
  const type = url.searchParams.get('type') || '';
  const db = getDb();

  const where: string[] = [];
  const params: unknown[] = [];
  if (volunteerId) {
    where.push('h.volunteer_id = ?');
    params.push(volunteerId);
  }
  if (type) {
    where.push('h.type = ?');
    params.push(type);
  }
  if (session.role === 'volunteer') {
    const own = db.prepare('SELECT id FROM volunteers WHERE user_id = ?').get(session.uid) as { id: string } | undefined;
    where.push('h.volunteer_id = ?');
    params.push(own?.id ?? '__none__');
  }
  const rows = db
    .prepare(
      `SELECT h.*, v.name AS volunteer_name FROM hours_records h JOIN volunteers v ON v.id = h.volunteer_id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY h.date DESC, h.created_at DESC`,
    )
    .all(...params);
  return ok({ records: rows });
}

export async function POST(req: Request) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');
  const volunteerId = String(body.volunteer_id ?? '').trim();
  const title = cleanText(body.title, 200);
  const hours = Number(body.hours ?? 0);
  if (!volunteerId) return bad('缺少参与者');
  if (!title) return bad('请填写项目名称');
  if (!Number.isFinite(hours) || hours <= 0 || hours > 1000) return bad('时长必须大于 0 且不超过 1000');
  if ('date' in body && body.date !== null && body.date !== '' && !isDateString(body.date)) {
    return bad('日期格式应为 YYYY-MM-DD');
  }
  if ('type' in body && !isOneOf(body.type, HOURS_TYPES)) return bad('时长类型不正确');
  const note = optionalText(body.note, 2000);
  if (note === undefined) return bad('备注过长');

  const db = getDb();
  const volunteer = db.prepare('SELECT name FROM volunteers WHERE id = ?').get(volunteerId) as { name: string } | undefined;
  if (!volunteer) return bad('未找到该参与者', 404);

  const eventId = body.event_id ? String(body.event_id) : null;
  if (eventId) {
    const ev = db.prepare('SELECT id FROM events WHERE id = ?').get(eventId);
    if (!ev) return bad('未找到关联活动', 404);
  }

  const id = uid('h');
  db.prepare(
    `INSERT INTO hours_records (id, volunteer_id, event_id, title, hours, date, type, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    volunteerId,
    eventId,
    title,
    hours,
    body.date || new Date().toISOString().slice(0, 10),
    body.type || '其他',
    note ?? null,
  );
  logActivity(db, 'hours', `为 ${volunteer.name} 登记 ${hours} 时（${title}）`, session.name);
  return ok({ id }, { status: 201 });
}
