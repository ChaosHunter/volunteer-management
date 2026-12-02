import { getDb, logActivity } from '@/lib/db';
import { requireAuth, ok, bad, readJson, optionalText } from '@/lib/api-helpers';
import { recordAuditLog, getClientIp } from '@/lib/audit';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role !== 'admin') return bad('仅管理员可审核组织入驻', 403);
  const { id } = await params;
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');

  const decision = body.decision;
  if (decision !== 'approve' && decision !== 'reject' && decision !== 'suspend') {
    return bad('审核结论必须是 approve、reject 或 suspend');
  }
  const note = optionalText(body.note, 500);
  if (note === undefined) return bad('审核备注过长');
  if ((decision === 'reject' || decision === 'suspend') && !note) {
    return bad('驳回或暂停组织时请填写原因');
  }

  const db = getDb();
  const org = db.prepare('SELECT id, name, owner_user_id FROM organizations WHERE id = ?').get(id) as
    | { id: string; name: string; owner_user_id: string }
    | undefined;
  if (!org) return bad('未找到该组织', 404);

  const nextStatus = decision === 'approve' ? 'approved' : decision === 'reject' ? 'rejected' : 'suspended';
  db.transaction(() => {
    db.prepare(
      `UPDATE organizations
       SET status = ?, review_note = ?, reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now')
       WHERE id = ?`,
    ).run(nextStatus, note ?? null, session.name, id);

    logActivity(
      db,
      'organization',
      `组织「${org.name}」审核结果：${nextStatus === 'approved' ? '已通过' : nextStatus === 'rejected' ? `已驳回（${note}）` : `已暂停（${note}）`}`,
      session.name,
    );
    recordAuditLog(db, {
      actorId: session.uid,
      actorRole: session.role,
      actorName: session.name,
      action: `organization.${nextStatus}`,
      targetType: 'organization',
      targetId: id,
      reason: note ?? null,
      ip: getClientIp(req),
    });
  }).immediate();

  return ok({ ok: true, status: nextStatus });
}
