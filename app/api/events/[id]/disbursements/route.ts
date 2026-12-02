import { getDb } from '@/lib/db';
import { requireAuth, ok, bad, readJson, optionalText } from '@/lib/api-helpers';
import { canManageEvent } from '@/lib/event-utils';
import { getDisbursementChecklist, markDirectDisbursement } from '@/lib/allowance';
import { getClientIp } from '@/lib/audit';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const { id } = await params;

  const db = getDb();
  const event = db
    .prepare('SELECT id, title, owner_user_id, allowance_type, allowance_amount, allowance_budget, allowance_note FROM events WHERE id = ?')
    .get(id) as
    | {
        id: string;
        title: string;
        owner_user_id: string | null;
        allowance_type: string;
        allowance_amount: number;
        allowance_budget: number;
        allowance_note: string | null;
      }
    | undefined;
  if (!event) return bad('未找到该活动', 404);
  if (!canManageEvent(session, event)) return bad('无权查看他人活动的补贴核对清单', 403);

  const items = getDisbursementChecklist(db, id);
  return ok({ event, items });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const { id } = await params;
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');

  const registrationId = body.registration_id ? String(body.registration_id).trim() : '';
  const batch = body.batch === true;
  if (!registrationId && !batch) return bad('请指定要标记的报名记录或使用批量标记');

  const note = 'note' in body ? optionalText(body.note, 300) : null;
  if (note === undefined) return bad('备注过长');

  const db = getDb();
  const event = db.prepare('SELECT id, title, owner_user_id FROM events WHERE id = ?').get(id) as
    | { id: string; title: string; owner_user_id: string | null }
    | undefined;
  if (!event) return bad('未找到该活动', 404);
  if (!canManageEvent(session, event)) return bad('无权操作他人活动', 403);

  if (batch) {
    const checklist = getDisbursementChecklist(db, id).filter((i) => i.status === 'pending');
    let marked = 0;
    for (const item of checklist) {
      const r = markDirectDisbursement(db, {
        eventId: id,
        eventTitle: event.title,
        registrationId: item.registration_id,
        note: note ?? '组织者批量确认已直接转账/现金发放',
        actorId: session.uid,
        actorRole: session.role,
        actorName: session.name,
        ip: getClientIp(req),
      });
      if (r.ok) marked++;
    }
    return ok({ ok: true, marked_count: marked });
  }

  const amountOverride =
    body.amount !== undefined && body.amount !== null ? Number(body.amount) : undefined;
  if (amountOverride !== undefined && (!Number.isInteger(amountOverride) || amountOverride < 0)) {
    return bad('金额格式不正确（单位为分）');
  }

  const res = markDirectDisbursement(db, {
    eventId: id,
    eventTitle: event.title,
    registrationId,
    note,
    amountOverrideCents: amountOverride,
    actorId: session.uid,
    actorRole: session.role,
    actorName: session.name,
    ip: getClientIp(req),
  });
  if (!res.ok) return bad(res.error, res.status);
  return ok({ ok: true, disbursement_id: res.disbursementId });
}
