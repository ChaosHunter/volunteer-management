import { getDb, logActivity } from '@/lib/db';
import { requireAuth, requireRole, ok, bad } from '@/lib/api-helpers';

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (!requireRole(session, 'admin', 'organizer')) return bad('需要组织者或管理员权限', 403);
  const { id } = await params;
  const db = getDb();
  const record = db
    .prepare(
      `SELECT h.title, h.hours, v.name AS volunteer_name
       FROM hours_records h JOIN volunteers v ON v.id = h.volunteer_id
       WHERE h.id = ?`,
    )
    .get(id) as { title: string; hours: number; volunteer_name: string } | undefined;
  if (!record) return bad('未找到该时长记录', 404);
  db.prepare('DELETE FROM hours_records WHERE id = ?').run(id);
  logActivity(db, 'hours', `删除 ${record.volunteer_name} 的时长记录（${record.title} ${record.hours} 时）`, session.name);
  return ok({ ok: true });
}
