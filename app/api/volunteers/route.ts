import { getDb, uid, logActivity } from '@/lib/db';
import {
  requireAuth,
  ok,
  bad,
  readJson,
  isOneOf,
  optionalText,
  cleanText,
} from '@/lib/api-helpers';
import type { VolunteerStatus } from '@/lib/types';

const VOLUNTEER_STATUSES: readonly VolunteerStatus[] = ['active', 'inactive', 'pending', 'blacklisted'];

function parseList(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((item): item is string => typeof item === 'string')
    .slice(0, 20)
    .map((s) => s.trim().slice(0, 50))
    .filter(Boolean);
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
  const total =
    session.role === 'volunteer'
      ? rows.length
      : ((db.prepare('SELECT COUNT(*) AS c FROM volunteers').get() as { c: number }).c ?? 0);
  return ok({ volunteers: rows.map(shape), total });
}

export async function POST(req: Request) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');
  const name = cleanText(body.name, 100);
  if (!name) return bad('姓名不能为空或过长');

  const gender = optionalText(body.gender, 20);
  const phone = optionalText(body.phone, 50);
  const email = optionalText(body.email, 254);
  const city = optionalText(body.city, 50);
  const org = optionalText(body.org, 100);
  const title = optionalText(body.title, 100);
  const note = optionalText(body.note, 2000);
  if ([gender, phone, email, city, org, title, note].includes(undefined)) return bad('参与者信息格式不正确');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return bad('邮箱格式不正确');
  if ('status' in body && !isOneOf(body.status, VOLUNTEER_STATUSES)) return bad('参与者状态不正确');
  if ('skills' in body && !Array.isArray(body.skills)) return bad('技能格式不正确');
  if ('interests' in body && !Array.isArray(body.interests)) return bad('兴趣格式不正确');

  const db = getDb();
  const id = uid('v');
  db.prepare(
    `INSERT INTO volunteers (id, name, gender, phone, email, city, org, title, skills, interests, status, note, joined_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date('now'))`,
  ).run(
    id,
    name,
    gender ?? null,
    phone ?? null,
    email ?? null,
    city ?? null,
    org ?? null,
    title ?? null,
    JSON.stringify(parseList(body.skills)),
    JSON.stringify(parseList(body.interests)),
    body.status ?? 'active',
    note ?? null,
  );
  logActivity(db, 'volunteer', `新增参与者 ${name}`, session.name);
  const row = db.prepare('SELECT * FROM volunteers WHERE id = ?').get(id) as VolRow;
  return ok(shape(row), { status: 201 });
}
