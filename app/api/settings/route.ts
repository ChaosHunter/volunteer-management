import { getDb } from '@/lib/db';
import { requireAuth, ok, bad, readJson } from '@/lib/api-helpers';
import { recordAuditLog, getClientIp } from '@/lib/audit';

const DEFAULTS: Record<string, string> = {
  org_name: '星辰活动',
  org_tagline: '让每一次活动高效有序',
  org_contact: '',
  org_email: '',
  allow_self_register: 'true',
  hours_round: '0.5',
  fiscal_year_start: '01-01',
  conflict_buffer_minutes: '30',
  max_overlapping_pending: '3',
  event_require_review: 'false',
  require_active_volunteer_for_signup: 'false',
  require_kyc_for_signup: 'false',
  max_no_show_90d: '3',
  checkin_max_accuracy_m: '500',
  max_event_capacity: '1000',
  max_org_total_capacity: '5000',
  max_orgs_per_user: '2',
  max_orgs_per_profile: '2',
  org_auto_approve: 'false',
};

const LIMITS: Record<string, number> = {
  org_name: 100,
  org_tagline: 200,
  org_contact: 50,
  org_email: 254,
};

function intInRange(text: string, min: number, max: number): boolean {
  const n = Number(text);
  return Number.isInteger(n) && n >= min && n <= max;
}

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
  if (session.role !== 'admin') return bad('仅系统管理员可修改全局设置', 403);
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');

  const entries: [string, string][] = [];
  for (const [key, value] of Object.entries(body)) {
    if (!(key in DEFAULTS)) continue;
    if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
      return bad('设置内容格式不正确');
    }
    const text = String(value ?? '').trim();
    if (key === 'org_name' && !text) return bad('平台名称不能为空');
    if (LIMITS[key] !== undefined && text.length > LIMITS[key]) return bad('设置内容过长');
    if (key === 'org_email' && text && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return bad('联系邮箱格式不正确');
    if (
      (key === 'allow_self_register' ||
        key === 'event_require_review' ||
        key === 'require_active_volunteer_for_signup' ||
        key === 'require_kyc_for_signup' ||
        key === 'org_auto_approve') &&
      text !== 'true' &&
      text !== 'false'
    ) {
      return bad('开关取值不正确');
    }
    if (key === 'hours_round' && !['0.25', '0.5', '1'].includes(text)) return bad('时长取整取值不正确');
    if (key === 'fiscal_year_start' && !/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(text)) {
      return bad('财年起始日期格式不正确');
    }
    if (key === 'conflict_buffer_minutes' && !intInRange(text, 0, 240)) return bad('冲突缓冲分钟数须在 0–240 之间');
    if (key === 'max_overlapping_pending' && !intInRange(text, 1, 10)) return bad('同窗最大待审数须在 1–10 之间');
    if (key === 'max_no_show_90d' && !intInRange(text, 0, 20)) return bad('90天爽约上限须在 0–20 之间');
    if (key === 'checkin_max_accuracy_m' && !intInRange(text, 50, 5000)) return bad('定位精度阈值须在 50–5000 米之间');
    if (key === 'max_event_capacity' && !intInRange(text, 0, 100000)) return bad('单场活动人数上限须在 0–100000 之间');
    if (key === 'max_org_total_capacity' && !intInRange(text, 0, 500000)) return bad('单组织总人数上限须在 0–500000 之间');
    if (key === 'max_orgs_per_user' && !intInRange(text, 1, 10)) return bad('单实名用户可建组织数须在 1–10 之间');
    if (key === 'max_orgs_per_profile' && !intInRange(text, 1, 10)) return bad('单套资料可建组织数须在 1–10 之间');
    entries.push([key, text]);
  }
  if (entries.length === 0) return ok({ ok: true });

  const db = getDb();
  const upsert = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  db.transaction((rows: [string, string][]) => {
    for (const [key, value] of rows) upsert.run(key, value);
    recordAuditLog(db, {
      actorId: session.uid,
      actorRole: session.role,
      actorName: session.name,
      action: 'settings.update',
      targetType: 'settings',
      targetId: 'global',
      ip: getClientIp(req),
      payload: Object.fromEntries(rows),
    });
  }).immediate(entries);
  return ok({ ok: true });
}
