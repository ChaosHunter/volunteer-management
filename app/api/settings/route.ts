import { getDb } from '@/lib/db';
import { requireAuth, ok, bad } from '@/lib/api-helpers';

const DEFAULTS: Record<string, string> = {
  org_name: '星辰公益',
  org_tagline: '让每一份善意都被记录',
  org_contact: '',
  org_email: '',
  allow_self_register: 'true',
  hours_round: '0.5',
  fiscal_year_start: '01-01',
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
  const body = await req.json();
  const db = getDb();
  const upsert = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  const tx = db.transaction((entries: [string, string][]) => {
    for (const [k, v] of entries) upsert.run(k, v);
  });
  const entries = Object.entries(body).filter(([k]) => k in DEFAULTS).map(([k, v]) => [k, String(v ?? '')] as [string, string]);
  tx(entries);
  return ok({ ok: true });
}
