import { getDb, uid, logActivity } from '@/lib/db';
import { requireAuth, ok, bad, readJson, isOneOf, isUniqueViolation, optionalText } from '@/lib/api-helpers';
import { canManageEvent, parsePayoutMethods } from '@/lib/event-utils';
import { checkSignupConflictsAndLimits, rejectOverlappingPendingRegistrations } from '@/lib/conflict';
import { recordAuditLog, getClientIp } from '@/lib/audit';
import type { PayoutMethod, RegStatus } from '@/lib/types';

const CREATE_STATUSES: readonly RegStatus[] = ['pending', 'approved'];

export async function GET(req: Request) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  const url = new URL(req.url);
  const eventId = url.searchParams.get('event_id') || '';
  const volunteerId = url.searchParams.get('volunteer_id') || '';
  const status = url.searchParams.get('status') || '';
  const db = getDb();

  const where: string[] = [];
  const params: unknown[] = [];
  if (eventId) {
    where.push('r.event_id = ?');
    params.push(eventId);
  }
  if (volunteerId) {
    where.push('r.volunteer_id = ?');
    params.push(volunteerId);
  }
  if (status) {
    where.push('r.status = ?');
    params.push(status);
  }
  if (session.role === 'volunteer') {
    const own = db.prepare('SELECT id FROM volunteers WHERE user_id = ?').get(session.uid) as { id: string } | undefined;
    where.push('r.volunteer_id = ?');
    params.push(own?.id ?? '__none__');
  } else if (session.role === 'organizer') {
    where.push('e.owner_user_id = ?');
    params.push(session.uid);
  }

  const rows = db
    .prepare(
      `SELECT r.*, v.name AS volunteer_name, v.phone AS volunteer_phone, v.city AS volunteer_city,
              e.title AS event_title, e.start_at AS event_start_at, e.end_at AS event_end_at,
              e.location AS event_location, e.checkin_required AS event_checkin_required,
              e.geofence_enabled AS event_geofence_enabled, e.checkin_lat AS event_checkin_lat,
              e.checkin_lng AS event_checkin_lng, e.checkin_radius_m AS event_checkin_radius_m,
              e.allowance_type AS event_allowance_type, e.allowance_amount AS event_allowance_amount,
              d.id AS disbursement_id, d.status AS disbursement_status, d.amount AS disbursement_amount,
              d.disburse_note, d.volunteer_feedback
       FROM registrations r
       JOIN volunteers v ON v.id = r.volunteer_id
       JOIN events e ON e.id = r.event_id
       LEFT JOIN allowance_disbursements d ON d.registration_id = r.id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY r.created_at DESC`,
    )
    .all(...params);
  return ok({ registrations: rows });
}

export async function POST(req: Request) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('请在活动前台报名', 403);
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');
  const eventId = String(body.event_id ?? '').trim();
  const volunteerId = String(body.volunteer_id ?? '').trim();
  if (!eventId || !volunteerId) return bad('缺少活动或参与者');
  const status: RegStatus = 'status' in body ? (body.status as RegStatus) : 'approved';
  if (!isOneOf(status, CREATE_STATUSES)) return bad('报名状态不正确');
  const note = optionalText(body.note, 2000);
  if (note === undefined) return bad('备注过长');

  const db = getDb();
  let outcome: { error: string; status: number } | { id: string; autoRejected: number };
  try {
    outcome = db.transaction((): { error: string; status: number } | { id: string; autoRejected: number } => {
      const event = db
        .prepare(
          `SELECT id, title, capacity, status, start_at, end_at, owner_user_id, allowed_payout_methods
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
            owner_user_id: string | null;
            allowed_payout_methods: string;
          }
        | undefined;
      if (!event) return { error: '未找到该活动', status: 404 };
      if (!canManageEvent(session, event)) return { error: '无权操作他人发布的活动', status: 403 };
      if (event.status === 'cancelled' || event.status === 'finished' || event.status === 'rejected') {
        return { error: '该活动不可报名', status: 400 };
      }
      const volunteer = db.prepare('SELECT name, status FROM volunteers WHERE id = ?').get(volunteerId) as
        | { name: string; status: string }
        | undefined;
      if (!volunteer) return { error: '未找到该参与者', status: 404 };

      const existing = db
        .prepare('SELECT id, status FROM registrations WHERE event_id = ? AND volunteer_id = ?')
        .get(eventId, volunteerId) as { id: string; status: string } | undefined;
      if (existing && existing.status !== 'cancelled' && existing.status !== 'rejected') {
        return { error: '该参与者已报名此活动', status: 409 };
      }

      const conflictCheck = checkSignupConflictsAndLimits(db, {
        volunteerId,
        volunteerStatus: volunteer.status,
        event,
        targetStatus: status === 'approved' ? 'approved' : 'pending',
        enforceNoShowLimit: false,
      });
      if (!conflictCheck.ok) {
        return { error: conflictCheck.error, status: conflictCheck.status };
      }

      if (event.capacity > 0) {
        const approved = db
          .prepare("SELECT COUNT(*) AS c FROM registrations WHERE event_id = ? AND status IN ('approved','pending')")
          .get(eventId) as { c: number };
        if (approved.c >= event.capacity) return { error: '活动名额已满', status: 409 };
      }

      const allowedMethods = parsePayoutMethods(event.allowed_payout_methods);
      const payoutMethod: PayoutMethod =
        body.payout_method && allowedMethods.includes(body.payout_method as PayoutMethod)
          ? (body.payout_method as PayoutMethod)
          : allowedMethods[0] ?? 'cash';

      let registrationId: string;
      if (existing) {
        registrationId = existing.id;
        db.prepare(
          `UPDATE registrations
           SET status = ?, checked_in_at = NULL, checked_out_at = NULL, hours = 0,
               note = ?, reject_reason = NULL, no_show = 0, no_show_at = NULL, payout_method = ?, created_at = datetime('now')
           WHERE id = ?`,
        ).run(status, note ?? null, payoutMethod, existing.id);
      } else {
        registrationId = uid('r');
        db.prepare(
          `INSERT INTO registrations (id, event_id, volunteer_id, status, note, payout_method)
           VALUES (?, ?, ?, ?, ?, ?)`,
        ).run(registrationId, eventId, volunteerId, status, note ?? null, payoutMethod);
      }

      let autoRejected = 0;
      if (status === 'approved') {
        const rejected = rejectOverlappingPendingRegistrations(db, {
          volunteerId,
          volunteerName: volunteer.name,
          approvedEvent: event,
          approvedRegId: registrationId,
          actorId: session.uid,
          actorRole: session.role,
          actorName: session.name,
        });
        autoRejected = rejected.length;
      }

      logActivity(db, 'registration', `${volunteer.name} 报名「${event.title}」`, session.name);
      recordAuditLog(db, {
        actorId: session.uid,
        actorRole: session.role,
        actorName: session.name,
        action: 'registration.create',
        targetType: 'registration',
        targetId: registrationId,
        ip: getClientIp(req),
        payload: { eventId, volunteerId, status, autoRejected },
      });
      return { id: registrationId, autoRejected };
    }).immediate();
  } catch (error) {
    if (isUniqueViolation(error)) return bad('该参与者已报名此活动', 409);
    throw error;
  }

  if ('error' in outcome) return bad(outcome.error, outcome.status);
  return ok({ id: outcome.id, auto_rejected_conflicts: outcome.autoRejected }, { status: 201 });
}
