import { getDb, logActivity } from '@/lib/db';
import { requireAuth, ok, bad, readJson, optionalText } from '@/lib/api-helpers';
import { recordAuditLog, getClientIp } from '@/lib/audit';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role !== 'admin') return bad('仅管理员可审核活动', 403);
  const { id } = await params;
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');

  const decision = body.decision;
  if (decision !== 'approve' && decision !== 'reject') {
    return bad('审核结论必须是 approve 或 reject');
  }
  const note = optionalText(body.note, 500);
  if (note === undefined) return bad('审核备注过长');
  if (decision === 'reject' && !note) return bad('驳回活动时请填写原因');

  const db = getDb();
  const event = db.prepare('SELECT id, title, status FROM events WHERE id = ?').get(id) as
    | { id: string; title: string; status: string }
    | undefined;
  if (!event) return bad('未找到该活动', 404);

  const nextStatus = decision === 'approve' ? 'open' : 'rejected';
  db.transaction(() => {
    db.prepare(
      `UPDATE events
       SET status = ?, review_note = ?, reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now')
       WHERE id = ?`,
    ).run(nextStatus, note ?? null, session.name, id);
    logActivity(
      db,
      'event',
      `活动「${event.title}」审核${decision === 'approve' ? '通过并开放报名' : `被驳回：${note}`}`,
      session.name,
    );
    recordAuditLog(db, {
      actorId: session.uid,
      actorRole: session.role,
      actorName: session.name,
      action: decision === 'approve' ? 'event.review_approve' : 'event.review_reject',
      targetType: 'event',
      targetId: id,
      reason: note ?? null,
      ip: getClientIp(req),
    });
  }).immediate();

  return ok({ ok: true, status: nextStatus });
}
