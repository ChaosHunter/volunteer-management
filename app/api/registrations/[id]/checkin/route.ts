import { getDb, logActivity } from '@/lib/db';
import { requireAuth, ok, bad } from '@/lib/api-helpers';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const { id } = await params;
  const db = getDb();
  const reg = db.prepare('SELECT * FROM registrations WHERE id = ?').get(id) as
    | { event_id: string; volunteer_id: string; status: string; checked_in_at: string | null }
    | undefined;
  if (!reg) return bad('未找到该报名记录', 404);
  if (reg.status === 'rejected' || reg.status === 'cancelled') return bad('该报名不可签到', 409);
  if (reg.checked_in_at) return ok({ ok: true, checked_in_at: reg.checked_in_at });

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare("UPDATE registrations SET checked_in_at = ?, status = 'approved' WHERE id = ?").run(now, id);
    const names = db
      .prepare('SELECT v.name AS vn, e.title AS et FROM volunteers v, events e WHERE v.id=? AND e.id=?')
      .get(reg.volunteer_id, reg.event_id) as { vn: string; et: string } | undefined;
    logActivity(db, 'checkin', `${names?.vn ?? '志愿者'} 在「${names?.et ?? ''}」签到`, session.name);
  }).immediate();
  return ok({ ok: true, checked_in_at: now });
}
