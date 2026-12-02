import { getDb, uid, logActivity } from '@/lib/db';
import { requireAuth, ok, bad, readJson, isUniqueViolation } from '@/lib/api-helpers';
import { ensureOwnVolunteer, getOwnVolunteer } from '@/lib/volunteer';
import { getBoolSetting } from '@/lib/settings';
import { parsePayoutMethods } from '@/lib/event-utils';
import { checkSignupConflictsAndLimits } from '@/lib/conflict';
import type { AllowanceType, PayoutMethod } from '@/lib/types';

type SignupOutcome = { error: string; status: number } | { id: string; payoutMethod: PayoutMethod };

export async function POST(req: Request) {
  const session = await requireAuth();
  if (!session) return bad('请先登录', 401);
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');
  const eventId = String(body.event_id ?? '').trim();
  if (!eventId) return bad('缺少活动');
  const requestedMethod = body.payout_method ? String(body.payout_method).trim() : '';
  const requestedAccountId = body.payout_account_id ? String(body.payout_account_id).trim() : '';

  const db = getDb();
  if (!getBoolSetting(db, 'allow_self_register', true)) {
    return bad('当前未开放自助报名', 403);
  }

  let outcome: SignupOutcome;
  try {
    outcome = db.transaction((): SignupOutcome => {
      const event = db
        .prepare(
          `SELECT id, title, capacity, status, start_at, end_at, require_kyc, allowance_type, allowance_amount, allowed_payout_methods
           FROM events WHERE id = ?`,
        )
        .get(eventId) as
        | {
            id: string;
            title: string;
            capacity: number;
            status: string;
            start_at: string;
            end_at: string;
            require_kyc: number;
            allowance_type: AllowanceType;
            allowance_amount: number;
            allowed_payout_methods: string;
          }
        | undefined;
      if (!event) return { error: '未找到该活动', status: 404 };
      if (event.status !== 'open' && event.status !== 'ongoing') return { error: '该活动不可报名', status: 400 };
      if (Date.now() > Date.parse(event.end_at)) return { error: '活动已超过结束时间，无法报名', status: 400 };

      let volunteer = getOwnVolunteer(db, session.uid);
      if (!volunteer) {
        volunteer = ensureOwnVolunteer(db, { id: session.uid, name: session.name, email: session.email });
      }

      const conflictCheck = checkSignupConflictsAndLimits(db, {
        volunteerId: volunteer.id,
        volunteerStatus: volunteer.status,
        userId: session.uid,
        event,
        targetStatus: 'pending',
      });
      if (!conflictCheck.ok) {
        return { error: conflictCheck.error, status: conflictCheck.status };
      }

      const allowedMethods = parsePayoutMethods(event.allowed_payout_methods);
      let payoutMethod: PayoutMethod = allowedMethods[0] ?? 'cash';
      if (requestedMethod) {
        if (!allowedMethods.includes(requestedMethod as PayoutMethod)) {
          return { error: '该活动不支持所选补贴接收方式', status: 400 };
        }
        payoutMethod = requestedMethod as PayoutMethod;
      }

      let payoutAccountId: string | null = null;
      const hasAllowance = event.allowance_type !== 'none' && event.allowance_amount > 0;
      if (payoutMethod !== 'cash') {
        const acc = requestedAccountId
          ? (db
              .prepare('SELECT id, channel FROM volunteer_payout_accounts WHERE id = ? AND volunteer_id = ?')
              .get(requestedAccountId, volunteer.id) as { id: string; channel: string } | undefined)
          : (db
              .prepare(
                'SELECT id, channel FROM volunteer_payout_accounts WHERE volunteer_id = ? AND channel = ? ORDER BY updated_at DESC LIMIT 1',
              )
              .get(volunteer.id, payoutMethod) as { id: string; channel: string } | undefined);

        if (acc && acc.channel === payoutMethod) {
          payoutAccountId = acc.id;
        } else if (hasAllowance && requestedMethod) {
          return {
            error: `请先在「我的空间」上传个人${payoutMethod === 'wechat' ? '微信' : '支付宝'}收款码或填写账号，以便组织者直接向你转账`,
            status: 400,
          };
        }
      }

      const existing = db
        .prepare('SELECT id, status FROM registrations WHERE event_id = ? AND volunteer_id = ?')
        .get(eventId, volunteer.id) as { id: string; status: string } | undefined;
      if (existing && existing.status !== 'cancelled' && existing.status !== 'rejected') {
        return { error: '你已报名此活动', status: 409 };
      }

      if (event.capacity > 0) {
        const c = db
          .prepare("SELECT COUNT(*) AS c FROM registrations WHERE event_id = ? AND status IN ('approved','pending')")
          .get(eventId) as { c: number };
        if (c.c >= event.capacity) return { error: '名额已满', status: 409 };
      }

      let registrationId: string;
      if (existing) {
        registrationId = existing.id;
        db.prepare(
          `UPDATE registrations
           SET status = 'pending', checked_in_at = NULL, checked_out_at = NULL, hours = 0,
               note = NULL, reject_reason = NULL, no_show = 0, no_show_at = NULL,
               payout_method = ?, payout_account_id = ?, created_at = datetime('now')
           WHERE id = ?`,
        ).run(payoutMethod, payoutAccountId, existing.id);
      } else {
        registrationId = uid('r');
        db.prepare(
          `INSERT INTO registrations (id, event_id, volunteer_id, status, payout_method, payout_account_id)
           VALUES (?, ?, ?, 'pending', ?, ?)`,
        ).run(registrationId, eventId, volunteer.id, payoutMethod, payoutAccountId);
      }
      logActivity(db, 'registration', `${volunteer.name} 自助报名「${event.title}」`, volunteer.name);
      return { id: registrationId, payoutMethod };
    }).immediate();
  } catch (error) {
    if (isUniqueViolation(error)) return bad('你已报名此活动', 409);
    throw error;
  }

  if ('error' in outcome) return bad(outcome.error, outcome.status);
  return ok({ id: outcome.id, status: 'pending', payout_method: outcome.payoutMethod }, { status: 201 });
}
