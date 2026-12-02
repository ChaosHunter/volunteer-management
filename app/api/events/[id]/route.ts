import { getDb, logActivity, categoryColor } from '@/lib/db';
import { getSession } from '@/lib/auth';
import {
  requireAuth,
  ok,
  bad,
  readJson,
  isOneOf,
  isDateTimeString,
  optionalText,
  optionalInt,
  cleanText,
  isHexColor,
} from '@/lib/api-helpers';
import { isValidCoord } from '@/lib/geo';
import { canManageEvent, parsePayoutMethods, shapeEventRow } from '@/lib/event-utils';
import { computeAllowanceBudgetCents } from '@/lib/allowance';
import { checkEventCapacityLimits } from '@/lib/org-onboarding';
import { getBoolSetting } from '@/lib/settings';
import { recordAuditLog, getClientIp } from '@/lib/audit';
import type { AllowanceType, EventStatus } from '@/lib/types';

const EVENT_STATUSES: readonly EventStatus[] = [
  'draft',
  'pending_review',
  'open',
  'ongoing',
  'finished',
  'cancelled',
  'rejected',
];
const ALLOWANCE_TYPES: readonly AllowanceType[] = ['none', 'fixed', 'hourly'];

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  const db = getDb();

  const event = db
    .prepare(
      `SELECT e.*,
              o.name AS organization_name,
              (SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id) AS registered_count,
              (SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id AND r.status IN ('approved','pending')) AS occupied_count,
              (SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id AND r.status='approved') AS approved_count,
              (SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id AND r.checked_in_at IS NOT NULL) AS checked_in_count
       FROM events e
       LEFT JOIN organizations o ON o.id = e.organization_id
       WHERE e.id = ?`,
    )
    .get(id) as (Record<string, unknown> & { status: string; owner_user_id: string | null }) | undefined;
  if (!event) return bad('未找到该活动', 404);

  const isPublicVisible = event.status === 'open' || event.status === 'ongoing' || event.status === 'finished';
  const canManage = session ? canManageEvent(session, { owner_user_id: event.owner_user_id }) : false;
  if (!canManage && !isPublicVisible) {
    return bad('未找到该活动', 404);
  }
  return ok({ event: shapeEventRow(event) });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const { id } = await params;
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');
  const db = getDb();
  const existing = db.prepare('SELECT * FROM events WHERE id = ?').get(id) as
    | (Record<string, unknown> & {
        title: string;
        status: EventStatus;
        owner_user_id: string | null;
        organization_id: string | null;
        start_at: string;
        end_at: string;
        capacity: number;
        allowance_type: AllowanceType;
        allowance_amount: number;
        geofence_enabled: number;
        checkin_lat: number | null;
        checkin_lng: number | null;
      })
    | undefined;
  if (!existing) return bad('未找到该活动', 404);
  if (!canManageEvent(session, existing)) return bad('无权修改他人发布的活动', 403);

  const fields: string[] = [];
  const values: unknown[] = [];

  let nextTitle = existing.title;
  if ('title' in body) {
    const title = cleanText(body.title, 200);
    if (!title) return bad('活动名称不能为空或过长');
    nextTitle = title;
    fields.push('title = ?');
    values.push(title);
  }

  const textFields: Array<[string, number]> = [
    ['summary', 500],
    ['description', 20000],
    ['location', 200],
    ['city', 50],
    ['requirements', 2000],
    ['organizer', 100],
    ['cover_color', 20],
    ['allowance_note', 500],
  ];
  if ('category' in body) {
    const category = cleanText(body.category, 50);
    if (!category) return bad('活动分类不能为空或过长');
    fields.push('category = ?');
    values.push(category);
  }
  for (const [key, max] of textFields) {
    if (!(key in body)) continue;
    const value = optionalText(body[key], max);
    if (value === undefined) return bad('活动信息格式不正确');
    if (key === 'cover_color' && value && !isHexColor(value)) return bad('封面色格式不正确');
    fields.push(`${key} = ?`);
    values.push(value);
  }

  const nextStart = 'start_at' in body ? (body.start_at as string) : existing.start_at;
  const nextEnd = 'end_at' in body ? (body.end_at as string) : existing.end_at;
  if (!isDateTimeString(nextStart) || !isDateTimeString(nextEnd)) return bad('活动时间格式不正确');
  if (new Date(nextEnd).getTime() <= new Date(nextStart).getTime()) return bad('结束时间必须晚于开始时间');
  if ('start_at' in body) {
    fields.push('start_at = ?');
    values.push(nextStart);
  }
  if ('end_at' in body) {
    fields.push('end_at = ?');
    values.push(nextEnd);
  }

  let nextStatus = existing.status;
  if ('status' in body) {
    if (!isOneOf(body.status, EVENT_STATUSES)) return bad('活动状态不正确');
    nextStatus = body.status as EventStatus;
    if (session.role === 'organizer') {
      const requireReview = getBoolSetting(db, 'event_require_review', false);
      if (requireReview && nextStatus === 'open') nextStatus = 'pending_review';
      if (nextStatus === 'rejected') return bad('组织者不可设置驳回状态', 403);
    }
    fields.push('status = ?');
    values.push(nextStatus);
  }

  const isPublishing = !['draft', 'finished', 'cancelled', 'rejected'].includes(nextStatus);
  if (session.role === 'organizer' && nextStatus !== 'draft') {
    const userRow = db.prepare('SELECT kyc_status FROM users WHERE id = ?').get(session.uid) as
      | { kyc_status: string }
      | undefined;
    if (userRow?.kyc_status !== 'verified') {
      return bad('发布正式活动需先完成实名认证与人脸核验', 403);
    }
    if (existing.organization_id) {
      const org = db.prepare('SELECT status FROM organizations WHERE id = ?').get(existing.organization_id) as
        | { status: string }
        | undefined;
      if (org && org.status !== 'approved') {
        return bad('所属组织尚未审核通过，不可发布活动', 403);
      }
    }
  }

  let nextCapacity = existing.capacity;
  if ('capacity' in body) {
    const capacity = optionalInt(body.capacity, 0, 100000);
    if (capacity === undefined) return bad('名额必须是非负整数');
    nextCapacity = capacity;
    fields.push('capacity = ?');
    values.push(capacity);
  }

  const capRes = checkEventCapacityLimits(db, {
    organizationId: existing.organization_id,
    capacity: nextCapacity,
    excludeEventId: id,
    isPublishing,
  });
  if (!capRes.ok) return bad(capRes.error, capRes.status);

  if ('require_kyc' in body) {
    fields.push('require_kyc = ?');
    values.push(body.require_kyc ? 1 : 0);
  }
  if ('checkin_required' in body) {
    fields.push('checkin_required = ?');
    values.push(body.checkin_required ? 1 : 0);
  }

  const nextGeofence = 'geofence_enabled' in body ? (body.geofence_enabled ? 1 : 0) : existing.geofence_enabled;
  const nextLat =
    'checkin_lat' in body
      ? body.checkin_lat !== null && body.checkin_lat !== ''
        ? Number(body.checkin_lat)
        : null
      : existing.checkin_lat;
  const nextLng =
    'checkin_lng' in body
      ? body.checkin_lng !== null && body.checkin_lng !== ''
        ? Number(body.checkin_lng)
        : null
      : existing.checkin_lng;
  if ((nextLat !== null || nextLng !== null) && !isValidCoord(nextLat, nextLng)) {
    return bad('经纬度坐标格式不正确');
  }
  if (nextGeofence === 1 && !isValidCoord(nextLat, nextLng)) {
    return bad('开启区域签到限制时，必须设置活动经纬度坐标');
  }
  if ('geofence_enabled' in body) {
    fields.push('geofence_enabled = ?');
    values.push(nextGeofence);
  }
  if ('checkin_lat' in body) {
    fields.push('checkin_lat = ?');
    values.push(nextLat);
  }
  if ('checkin_lng' in body) {
    fields.push('checkin_lng = ?');
    values.push(nextLng);
  }
  if ('checkin_radius_m' in body) {
    const radius = optionalInt(body.checkin_radius_m, 20, 50000);
    if (radius === undefined) return bad('签到半径须在 20 至 50000 米之间');
    fields.push('checkin_radius_m = ?');
    values.push(radius);
  }

  let nextAllowanceType = existing.allowance_type;
  let nextAllowanceAmount = existing.allowance_amount;
  if ('allowance_type' in body) {
    if (!isOneOf(body.allowance_type, ALLOWANCE_TYPES)) return bad('补贴方式不正确');
    nextAllowanceType = body.allowance_type as AllowanceType;
    fields.push('allowance_type = ?');
    values.push(nextAllowanceType);
  }
  if ('allowance_amount' in body) {
    const amount = optionalInt(body.allowance_amount, 0, 10_000_000);
    if (amount === undefined) return bad('补贴金额格式不正确（单位为分）');
    nextAllowanceAmount = amount;
    fields.push('allowance_amount = ?');
    values.push(amount);
  }
  if (nextAllowanceType !== 'none' && nextAllowanceAmount > 0 && nextCapacity <= 0) {
    return bad('包含活动补贴参考时，必须设置大于 0 的招募名额');
  }
  if (
    'allowance_type' in body ||
    'allowance_amount' in body ||
    'capacity' in body ||
    'start_at' in body ||
    'end_at' in body
  ) {
    fields.push('allowance_budget = ?');
    values.push(computeAllowanceBudgetCents(nextAllowanceType, nextAllowanceAmount, nextCapacity, nextStart, nextEnd));
  }

  if ('allowed_payout_methods' in body) {
    fields.push('allowed_payout_methods = ?');
    values.push(JSON.stringify(parsePayoutMethods(body.allowed_payout_methods)));
  }
  if ('category' in body && !('cover_color' in body)) {
    fields.push('cover_color = ?');
    values.push(categoryColor(String(body.category ?? '其他'), db));
  }

  if (fields.length === 0) return ok({ ok: true });
  fields.push("updated_at = datetime('now')");
  values.push(id);

  const outcome = db.transaction((): { error?: string; status?: number } => {
    if ('capacity' in body && nextCapacity > 0) {
      const occ = db
        .prepare("SELECT COUNT(*) AS c FROM registrations WHERE event_id = ? AND status IN ('approved','pending')")
        .get(id) as { c: number };
      if (nextCapacity < occ.c) {
        return { error: `当前已有 ${occ.c} 人占用名额，不可将名额缩容至 ${nextCapacity}`, status: 409 };
      }
    }
    db.prepare(`UPDATE events SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    logActivity(db, 'event', `更新活动 ${nextTitle}`, session.name);
    recordAuditLog(db, {
      actorId: session.uid,
      actorRole: session.role,
      actorName: session.name,
      action: 'event.update',
      targetType: 'event',
      targetId: id,
      ip: getClientIp(req),
    });
    return {};
  }).immediate();

  if (outcome.error) return bad(outcome.error, outcome.status ?? 409);
  return ok({ ok: true });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role !== 'admin') return bad('需要管理员权限', 403);
  const { id } = await params;
  const db = getDb();
  const existing = db.prepare('SELECT title FROM events WHERE id = ?').get(id) as { title: string } | undefined;
  if (!existing) return bad('未找到该活动', 404);
  db.transaction(() => {
    db.prepare('UPDATE hours_records SET event_id = NULL, registration_id = NULL WHERE event_id = ?').run(id);
    db.prepare('DELETE FROM events WHERE id = ?').run(id);
    logActivity(db, 'event', `删除活动 ${existing.title}`, session.name);
    recordAuditLog(db, {
      actorId: session.uid,
      actorRole: session.role,
      actorName: session.name,
      action: 'event.delete',
      targetType: 'event',
      targetId: id,
      ip: getClientIp(req),
      payload: { title: existing.title },
    });
  }).immediate();
  return ok({ ok: true });
}
