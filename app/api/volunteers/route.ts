import { getDb, uid, logActivity } from '@/lib/db';
import { requireAuth, ok, bad } from '@/lib/api-helpers';

function parseList(v: unknown): string[] {
  return Array.isArray(v) ? v.map(String) : [];
}

interface VolRow {
  [k: string]: unknown;
  skills: string;
  interests: string;
}

function shape(row: VolRow) {
  return {
    ...row,
    skills: safeJson(row.skills),
    interests: safeJson(row.interests),
  };
}
function safeJson(s: string): string[] {
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

export async function GET(req: Request) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  const url = new URL(req.url);
  const q = (url.searchParams.get('q') || '').trim();
  const status = url.searchParams.get('status') || '';
  const db = getDb();

  const where: string[] = [];
  const params: unknown[] = [];
  if (session.role === 'volunteer') {
    // volunteers may only read their own profile
    where.push('v.user_id = ?');
    params.push(session.uid);
  }
  if (q) {
    where.push('(v.name LIKE ? OR v.phone LIKE ? OR v.email LIKE ? OR v.city LIKE ? OR v.org LIKE ? OR v.title LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like, like, like);
  }
  if (status) {
    where.push('v.status = ?');
    params.push(status);
  }
  const sql = `
    SELECT v.*, COALESCE(SUM(h.hours),0) AS hours, COUNT(DISTINCT h.event_id) AS events_count
    FROM volunteers v LEFT JOIN hours_records h ON h.volunteer_id = v.id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    GROUP BY v.id ORDER BY hours DESC, v.name`;
  const rows = db.prepare(sql).all(...params) as VolRow[];
  const total = db.prepare('SELECT COUNT(*) AS c FROM volunteers').get() as { c: number };
  return ok({ volunteers: rows.map(shape), total: total.c });
}

export async function POST(req: Request) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const body = await req.json();
  const name = String(body.name || '').trim();
  if (!name) return bad('姓名不能为空');

  const db = getDb();
  const id = uid('v');
  db.prepare(
    `INSERT INTO volunteers (id, name, gender, phone, email, city, org, title, skills, interests, status, note, joined_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date('now'))`,
  ).run(
    id,
    name,
    body.gender ?? null,
    body.phone ?? null,
    body.email ?? null,
    body.city ?? null,
    body.org ?? null,
    body.title ?? null,
    JSON.stringify(parseList(body.skills)),
    JSON.stringify(parseList(body.interests)),
    body.status ?? 'active',
    body.note ?? null,
  );
  logActivity(db, 'volunteer', `新增志愿者 ${name}`, session.name);
  const row = db.prepare('SELECT * FROM volunteers WHERE id = ?').get(id) as VolRow;
  return ok(shape(row), { status: 201 });
}
