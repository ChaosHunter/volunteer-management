import { getDb, logActivity } from '@/lib/db';
import { requireAuth, ok, bad, readJson, optionalText } from '@/lib/api-helpers';
import { getOwnVolunteer } from '@/lib/volunteer';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('请先登录', 401);
  const { id } = await params;
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');

  const decision = body.decision;
  if (decision !== 'confirmed' && decision !== 'disputed') {
    return bad('状态必须是 confirmed 或 disputed');
  }
  const feedback = 'feedback' in body ? optionalText(body.feedback, 300) : null;
  if (feedback === undefined) return bad('反馈内容过长');
  if (decision === 'disputed' && !feedback) {
    return bad('反馈未收到或有误时请填写具体说明');
  }

  const db = getDb();
  const own = getOwnVolunteer(db, session.uid);
  if (!own) return bad('未找到你的参与者档案', 404);

  const row = db
    .prepare(
      `SELECT d.id, d.volunteer_id, d.status, e.title AS event_title
       FROM allowance_disbursements d
       JOIN events e ON e.id = d.event_id
       WHERE d.id = ?`,
    )
    .get(id) as { id: string; volunteer_id: string; status: string; event_title: string } | undefined;

  if (!row) return bad('未找到该补贴发放记录', 404);
  if (row.volunteer_id !== own.id) return bad('无权操作他人记录', 403);
  if (row.status === 'pending') return bad('组织者尚未标记发放，暂不可确认', 409);

  db.transaction(() => {
    if (decision === 'confirmed') {
      db.prepare(
        "UPDATE allowance_disbursements SET status = 'confirmed', volunteer_confirmed_at = datetime('now'), volunteer_feedback = NULL WHERE id = ?",
      ).run(id);
      logActivity(db, 'allowance', `${own.name} 确认已收到「${row.event_title}」活动补贴`, own.name);
    } else {
      db.prepare("UPDATE allowance_disbursements SET status = 'disputed', volunteer_feedback = ? WHERE id = ?").run(
        feedback,
        id,
      );
      logActivity(db, 'allowance', `${own.name} 反馈「${row.event_title}」补贴有异议：${feedback}`, own.name);
    }
  }).immediate();

  return ok({ ok: true, status: decision });
}
