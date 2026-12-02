import type Database from 'better-sqlite3';
import { uid, logActivity } from './db';
import { recordAuditLog } from './audit';
import { parsePayoutMethods } from './event-utils';
import type { AllowanceDisbursementItem, AllowanceType, PayoutMethod } from './types';

export function computeScheduledHours(startAt: string, endAt: string): number {
  const s = Date.parse(startAt);
  const e = Date.parse(endAt);
  if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return 0;
  return Math.round(((e - s) / 3600000) * 100) / 100;
}

export function computeAllowanceBudgetCents(
  allowanceType: AllowanceType,
  allowanceAmountCents: number,
  capacity: number,
  startAt: string,
  endAt: string,
): number {
  if (allowanceType === 'none' || allowanceAmountCents <= 0 || capacity <= 0) return 0;
  if (allowanceType === 'fixed') return capacity * allowanceAmountCents;
  const hours = computeScheduledHours(startAt, endAt);
  return Math.round(capacity * hours * allowanceAmountCents);
}

export function computePayableAllowanceCents(
  event: { allowance_type: AllowanceType; allowance_amount: number; start_at: string; end_at: string },
  actualHours: number,
): number {
  if (event.allowance_type === 'none' || event.allowance_amount <= 0) return 0;
  if (event.allowance_type === 'fixed') return event.allowance_amount;
  const maxHours = computeScheduledHours(event.start_at, event.end_at);
  const effectiveHours = Math.max(0, Math.min(actualHours, maxHours || actualHours));
  return Math.round(effectiveHours * event.allowance_amount);
}

/**
 * Build the organizer's attendance & direct-transfer checklist for an event.
 * Platform holds zero funds: each row surfaces the volunteer's own collection QR / account
 * so the organizer can transfer directly from their own WeChat / Alipay or pay cash.
 */
export function getDisbursementChecklist(db: Database.Database, eventId: string): AllowanceDisbursementItem[] {
  const event = db
    .prepare(
      'SELECT id, start_at, end_at, checkin_required, allowance_type, allowance_amount, allowed_payout_methods FROM events WHERE id = ?',
    )
    .get(eventId) as
    | {
        id: string;
        start_at: string;
        end_at: string;
        checkin_required: number;
        allowance_type: AllowanceType;
        allowance_amount: number;
        allowed_payout_methods: string;
      }
    | undefined;
  if (!event) return [];

  const allowedMethods = parsePayoutMethods(event.allowed_payout_methods);
  const defaultMethod: PayoutMethod = allowedMethods[0] ?? 'cash';
  const scheduledHours = computeScheduledHours(event.start_at, event.end_at);

  const regs = db
    .prepare(
      `SELECT r.id AS registration_id, r.volunteer_id, v.name AS volunteer_name, v.phone AS volunteer_phone,
              r.checked_in_at, r.checked_out_at, r.hours, r.payout_method, r.payout_account_id,
              d.id AS disbursement_id, d.status AS disbursement_status, d.amount AS disbursement_amount,
              d.channel AS disbursement_channel, d.disbursed_by, d.disbursed_at, d.disburse_note,
              d.volunteer_confirmed_at, d.volunteer_feedback
       FROM registrations r
       JOIN volunteers v ON v.id = r.volunteer_id
       LEFT JOIN allowance_disbursements d ON d.registration_id = r.id
       WHERE r.event_id = ? AND r.status = 'approved'
       ORDER BY r.created_at ASC`,
    )
    .all(eventId) as Array<{
    registration_id: string;
    volunteer_id: string;
    volunteer_name: string;
    volunteer_phone: string | null;
    checked_in_at: string | null;
    checked_out_at: string | null;
    hours: number;
    payout_method: PayoutMethod | null;
    payout_account_id: string | null;
    disbursement_id: string | null;
    disbursement_status: AllowanceDisbursementItem['status'] | null;
    disbursement_amount: number | null;
    disbursement_channel: PayoutMethod | null;
    disbursed_by: string | null;
    disbursed_at: string | null;
    disburse_note: string | null;
    volunteer_confirmed_at: string | null;
    volunteer_feedback: string | null;
  }>;

  const out: AllowanceDisbursementItem[] = [];
  for (const r of regs) {
    const attended = Boolean(r.checked_in_at && r.checked_out_at) || (event.checkin_required === 0 && r.hours > 0);
    if (!attended && !r.disbursement_id) continue;

    const channel: PayoutMethod = r.disbursement_channel ?? r.payout_method ?? defaultMethod;
    const effectiveHours = r.hours > 0 ? r.hours : scheduledHours;
    const calcAmount = computePayableAllowanceCents(event, effectiveHours);
    const amount = r.disbursement_amount ?? calcAmount;

    let accountNo: string | null = null;
    let accountName: string | null = null;
    let qrImageUrl: string | null = null;

    if (channel !== 'cash') {
      const acc = r.payout_account_id
        ? (db
            .prepare('SELECT account_no, account_name, qr_image_url FROM volunteer_payout_accounts WHERE id = ? AND volunteer_id = ?')
            .get(r.payout_account_id, r.volunteer_id) as
            | { account_no: string; account_name: string; qr_image_url: string | null }
            | undefined)
        : (db
            .prepare(
              'SELECT account_no, account_name, qr_image_url FROM volunteer_payout_accounts WHERE volunteer_id = ? AND channel = ? ORDER BY updated_at DESC LIMIT 1',
            )
            .get(r.volunteer_id, channel) as
            | { account_no: string; account_name: string; qr_image_url: string | null }
            | undefined);
      accountNo = acc?.account_no ?? null;
      accountName = acc?.account_name ?? null;
      qrImageUrl = acc?.qr_image_url ?? null;
    }

    out.push({
      registration_id: r.registration_id,
      volunteer_id: r.volunteer_id,
      volunteer_name: r.volunteer_name,
      volunteer_phone: r.volunteer_phone,
      hours: r.hours,
      checked_in_at: r.checked_in_at,
      checked_out_at: r.checked_out_at,
      channel,
      amount,
      account_no: accountNo,
      account_name: accountName,
      qr_image_url: qrImageUrl,
      disbursement_id: r.disbursement_id,
      status: r.disbursement_status ?? 'pending',
      disbursed_by: r.disbursed_by,
      disbursed_at: r.disbursed_at,
      disburse_note: r.disburse_note,
      volunteer_confirmed_at: r.volunteer_confirmed_at,
      volunteer_feedback: r.volunteer_feedback,
    });
  }
  return out;
}

export function markDirectDisbursement(
  db: Database.Database,
  params: {
    eventId: string;
    eventTitle: string;
    registrationId: string;
    note?: string | null;
    amountOverrideCents?: number;
    actorId: string;
    actorRole: string;
    actorName: string;
    ip?: string | null;
  },
): { ok: true; disbursementId: string } | { ok: false; error: string; status: number } {
  const checklist = getDisbursementChecklist(db, params.eventId);
  const item = checklist.find((c) => c.registration_id === params.registrationId);
  if (!item) {
    return { ok: false, error: '该报名尚未完成有效出勤打卡或确认，暂不可登记补贴发放', status: 400 };
  }
  const amount =
    params.amountOverrideCents !== undefined && Number.isInteger(params.amountOverrideCents) && params.amountOverrideCents >= 0
      ? params.amountOverrideCents
      : item.amount;

  let disbursementId = item.disbursement_id;
  db.transaction(() => {
    if (disbursementId) {
      db.prepare(
        `UPDATE allowance_disbursements
         SET channel = ?, amount = ?, status = 'disbursed', disbursed_by = ?, disbursed_at = datetime('now'),
             disburse_note = ?, volunteer_feedback = NULL
         WHERE id = ?`,
      ).run(item.channel, amount, params.actorName, params.note ?? null, disbursementId);
    } else {
      disbursementId = uid('ad');
      db.prepare(
        `INSERT INTO allowance_disbursements
         (id, event_id, registration_id, volunteer_id, channel, amount, status, disbursed_by, disbursed_at, disburse_note)
         VALUES (?, ?, ?, ?, ?, ?, 'disbursed', ?, datetime('now'), ?)`,
      ).run(
        disbursementId,
        params.eventId,
        item.registration_id,
        item.volunteer_id,
        item.channel,
        amount,
        params.actorName,
        params.note ?? null,
      );
    }

    logActivity(
      db,
      'allowance',
      `${params.actorName} 标记已直接向 ${item.volunteer_name} 发放「${params.eventTitle}」活动补贴 ¥${(amount / 100).toFixed(2)}`,
      params.actorName,
    );
    recordAuditLog(db, {
      actorId: params.actorId,
      actorRole: params.actorRole,
      actorName: params.actorName,
      action: 'allowance.mark_disbursed',
      targetType: 'registration',
      targetId: item.registration_id,
      reason: params.note ?? null,
      ip: params.ip ?? null,
      payload: { eventId: params.eventId, channel: item.channel, amount },
    });
  }).immediate();

  return { ok: true, disbursementId: disbursementId! };
}
