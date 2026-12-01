import { getDb, logActivity } from '@/lib/db';
import { requireAuth, ok, bad } from '@/lib/api-helpers';
import { getOwnVolunteer } from '@/lib/volunteer';

export async function POST(req: Request) {
  const session = await requireAuth();
  if (!session) return bad('请先登录', 401);
  let body: { registration_id?: string };
  try { body = await req.json(); } catch { return bad('请求格式错误'); }
  const regId = String(body.registration_id || '');
  if (!regId) return bad('缺少报名记录');

  const db = getDb();
  const own = getOwnVolunteer(db, session.uid);
  const reg = db.prepare('SELECT id, volunteer_id, checked_in_at FROM registrations WHERE id = ?').get(regId) as
    | { id: string; volunteer_id: string; checked_in_at: string | null }
    | undefined;
  if (!reg) return bad('未找到该报名记录', 404);
  if (!own || reg.volunteer_id !== own.id) return bad('无权操作', 403);
  if (reg.checked_in_at) return bad('已签到的报名无法取消');

  db.prepare('DELETE FROM registrations WHERE id = ?').run(regId);
  logActivity(db, 'registration', `${own.name} 取消报名`, own.name);
  return ok({ ok: true });
}
