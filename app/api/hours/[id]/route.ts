import { getDb, logActivity } from '@/lib/db';
import { requireAuth, ok, bad } from '@/lib/api-helpers';

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const { id } = await params;
  const db = getDb();
  const existing = db
    .prepare(
      `SELECT h.title, h.hours, h.registration_id, v.name
       FROM hours_records h JOIN volunteers v ON v.id = h.volunteer_id WHERE h.id = ?`,
    )
    .get(id) as { title: string; hours: number; registration_id: string | null; name: string } | undefined;
  if (!existing) return bad('未找到该时长记录', 404);
  if (existing.registration_id) return bad('该时长由签退自动生成，请通过报名记录调整', 409);
  db.transaction(() => {
    db.prepare('DELETE FROM hours_records WHERE id = ?').run(id);
    logActivity(db, 'hours', `删除 ${existing.name} 的 ${existing.hours} 时记录（${existing.title}）`, session.name);
  }).immediate();
  return ok({ ok: true });
}
