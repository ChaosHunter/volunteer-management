import { getDb } from '@/lib/db';
import { requireAuth, ok, bad, readJson } from '@/lib/api-helpers';

const DEFAULTS: Record<string, string> = {
  org_name: '星辰公益',
  org_tagline: '让每一份善意都被记录',
  org_contact: '',
  org_email: '',
  allow_self_register: 'true',
  hours_round: '0.5',
  fiscal_year_start: '01-01',
};

const LIMITS: Record<string, number> = {
  org_name: 100,
  org_tagline: 200,
  org_contact: 50,
  org_email: 254,
};

export async function GET() {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const db = getDb();
  const rows = db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[];
  const map = { ...DEFAULTS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
  return ok({ settings: map });
}

export async function PUT(req: Request) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');

  const entries: [string, string][] = [];
  for (const [key, value] of Object.entries(body)) {
    if (!(key in DEFAULTS)) continue;
    if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
      return bad('设置内容格式不正确');
    }
    const text = String(value ?? '').trim();
    if (key === 'org_name' && !text) return bad('组织名称不能为空');
    if (LIMITS[key] !== undefined && text.length > LIMITS[key]) return bad('设置内容过长');
    if (key === 'org_email' && text && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return bad('联系邮箱格式不正确');
    if (key === 'allow_self_register' && text !== 'true' && text !== 'false') return bad('自助报名开关取值不正确');
    if (key === 'hours_round' && !['0.25', '0.5', '1'].includes(text)) return bad('时长取整取值不正确');
    if (key === 'fiscal_year_start' && !/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(text)) {
      return bad('财年起始日期格式不正确');
    }
    entries.push([key, text]);
  }
  if (entries.length === 0) return ok({ ok: true });

  const db = getDb();
  const upsert = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  db.transaction((rows: [string, string][]) => {
    for (const [key, value] of rows) upsert.run(key, value);
  }).immediate(entries);
  return ok({ ok: true });
}
