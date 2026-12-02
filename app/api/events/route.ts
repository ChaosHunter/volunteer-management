import { randomBytes } from 'node:crypto';
import { getDb, uid, logActivity, categoryColor } from '@/lib/db';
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
import { getBoolSetting } from '@/lib/settings';
import { isValidCoord, haversineMeters } from '@/lib/geo';
import { parsePayoutMethods, shapeEventRow } from '@/lib/event-utils';
import { computeAllowanceBudgetCents } from '@/lib/allowance';
import { checkEventCapacityLimits } from '@/lib/org-onboarding';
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

export async function GET(req: Request) {
  const session = await getSession();
  const isAdmin = session?.role === 'admin';
  const isOrganizer = session?.role === 'organizer';
  const url = new URL(req.url);
  const isPublicMode = url.searchParams.get('public') === '1';
  const q = (url.searchParams.get('q') || '').trim();
  const status = url.searchParams.get('status') || '';
  const category = url.searchParams.get('category') || '';
  const sort = url.searchParams.get('sort') || 'newest';
  const onlyAvailable = url.searchParams.get('available') === '1';
  const payoutMethod = url.searchParams.get('payout_method') || '';
  const userLatRaw = url.searchParams.get('lat');
  const userLngRaw = url.searchParams.get('lng');
  const userLat = userLatRaw !== null && userLatRaw !== '' ? Number(userLatRaw) : null;
  const userLng = userLngRaw !== null && userLngRaw !== '' ? Number(userLngRaw) : null;
  const hasUserCoord = isValidCoord(userLat, userLng);

  const db = getDb();

  const where: string[] = [];
  const params: unknown[] = [];

  if (isPublicMode || (!isAdmin && !isOrganizer)) {
    where.push("e.status IN ('open','ongoing','finished')");
  } else if (isOrganizer) {
    where.push('e.owner_user_id = ?');
    params.push(session.uid);
  }

  if (q) {
    where.push('(e.title LIKE ? OR e.location LIKE ? OR e.city LIKE ? OR e.category LIKE ? OR e.summary LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }
  if (status) {
    where.push('e.status = ?');
    params.push(status);
  }
  if (category) {
    where.push('e.category = ?');
    params.push(category);
  }
  if (payoutMethod && ['wechat', 'alipay', 'cash'].includes(payoutMethod)) {
    where.push('e.allowed_payout_methods LIKE ?');
    params.push(`%"${payoutMethod}"%`);
  }
  if (onlyAvailable) {
    where.push("e.status IN ('open','ongoing')");
    where.push('(e.capacity = 0 OR COALESCE(r.occupied_count, 0) < e.capacity)');
  }

  let orderSql = 'datetime(e.created_at) DESC, e.rowid DESC';
  if (sort === 'updated') orderSql = 'datetime(e.updated_at) DESC, e.rowid DESC';
  else if (sort === 'start_asc') orderSql = 'e.start_at ASC, datetime(e.created_at) DESC';
  else if (sort === 'occupied_desc') orderSql = 'occupied_count DESC, datetime(e.created_at) DESC';
  else if (sort === 'slots_desc') {
    orderSql =
      'CASE WHEN e.capacity = 0 THEN 999999 ELSE MAX(0, e.capacity - COALESCE(r.occupied_count, 0)) END DESC, datetime(e.created_at) DESC';
  } else if (sort === 'pending_review') {
    orderSql = "CASE WHEN e.status = 'pending_review' THEN 0 ELSE 1 END ASC, datetime(e.created_at) DESC";
  }

  const rows = db
    .prepare(
      `SELECT e.*,
              o.name AS organization_name,
              COALESCE(r.registered_count, 0) AS registered_count,
              COALESCE(r.occupied_count, 0) AS occupied_count,
              COALESCE(r.approved_count, 0) AS approved_count,
              COALESCE(r.checked_in_count, 0) AS checked_in_count,
              COALESCE(r.pending_count, 0) AS pending_count
       FROM events e
       LEFT JOIN organizations o ON o.id = e.organization_id
       LEFT JOIN (
         SELECT event_id,
                COUNT(*) AS registered_count,
                SUM(CASE WHEN status IN ('approved','pending') THEN 1 ELSE 0 END) AS occupied_count,
                SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved_count,
                SUM(CASE WHEN checked_in_at IS NOT NULL THEN 1 ELSE 0 END) AS checked_in_count,
                SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_count
         FROM registrations GROUP BY event_id
       ) r ON r.event_id = e.id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY ${orderSql}`,
    )
    .all(...params) as Array<Record<string, unknown>>;

  const shaped = rows.map((row) => {
    const item = shapeEventRow(row) as Record<string, unknown>;
    if (hasUserCoord && isValidCoord(row.checkin_lat, row.checkin_lng)) {
      item.distance_m = Math.round(
        haversineMeters(userLat as number, userLng as number, row.checkin_lat as number, row.checkin_lng as number),
      );
    } else {
      item.distance_m = null;
    }
    return item;
  });

  if (sort === 'distance_asc' && hasUserCoord) {
    shaped.sort((a, b) => {
      const da = typeof a.distance_m === 'number' ? a.distance_m : Number.MAX_SAFE_INTEGER;
      const dbDist = typeof b.distance_m === 'number' ? b.distance_m : Number.MAX_SAFE_INTEGER;
      return da - dbDist;
    });
  }

  return ok({ events: shaped });
}

export async function POST(req: Request) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');
  const title = cleanText(body.title, 200);
  if (!title) return bad('活动名称不能为空或过长');
  if (!isDateTimeString(body.start_at) || !isDateTimeString(body.end_at)) return bad('请填写活动起止时间');
  if (new Date(body.end_at).getTime() <= new Date(body.start_at).getTime()) return bad('结束时间必须晚于开始时间');

  const categoryText = optionalText(body.category, 50);
  const summary = optionalText(body.summary, 500);
  const description = optionalText(body.description, 20000);
  const location = optionalText(body.location, 200);
  const city = optionalText(body.city, 50);
  const requirements = optionalText(body.requirements, 2000);
  const organizer = optionalText(body.organizer, 100);
  const coverColor = optionalText(body.cover_color, 20);
  const allowanceNote = optionalText(body.allowance_note, 500);
  if ([categoryText, summary, description, location, city, requirements, organizer, coverColor, allowanceNote].includes(undefined)) {
    return bad('活动信息格式不正确');
  }
  const category = categoryText ?? '其他';
  if (coverColor && !isHexColor(coverColor)) return bad('封面色格式不正确');

  const capacity = body.capacity === undefined ? 0 : optionalInt(body.capacity, 0, 100000);
  if (capacity === undefined) return bad('名额必须是非负整数');

  const requestedStatus: EventStatus = 'status' in body ? (body.status as EventStatus) : 'open';
  if (!isOneOf(requestedStatus, EVENT_STATUSES)) return bad('活动状态不正确');

  const requireKyc = body.require_kyc ? 1 : 0;
  const checkinRequired = body.checkin_required === undefined ? 1 : body.checkin_required ? 1 : 0;
  const geofenceEnabled = body.geofence_enabled ? 1 : 0;
  const checkinLat = body.checkin_lat !== undefined && body.checkin_lat !== null && body.checkin_lat !== '' ? Number(body.checkin_lat) : null;
  const checkinLng = body.checkin_lng !== undefined && body.checkin_lng !== null && body.checkin_lng !== '' ? Number(body.checkin_lng) : null;
  if ((checkinLat !== null || checkinLng !== null) && !isValidCoord(checkinLat, checkinLng)) {
    return bad('经纬度坐标格式不正确');
  }
  if (geofenceEnabled === 1 && !isValidCoord(checkinLat, checkinLng)) {
    return bad('开启区域签到限制时，必须设置活动经纬度坐标');
  }
  const checkinRadiusM = body.checkin_radius_m === undefined ? 200 : optionalInt(body.checkin_radius_m, 20, 50000);
  if (checkinRadiusM === undefined) return bad('签到半径须在 20 至 50000 米之间');

  const allowanceType: AllowanceType = 'allowance_type' in body ? (body.allowance_type as AllowanceType) : 'none';
  if (!isOneOf(allowanceType, ALLOWANCE_TYPES)) return bad('补贴方式不正确');
  const allowanceAmount = body.allowance_amount === undefined ? 0 : optionalInt(body.allowance_amount, 0, 10_000_000);
  if (allowanceAmount === undefined) return bad('补贴金额格式不正确（单位为分）');
  if (allowanceType !== 'none' && allowanceAmount > 0 && capacity <= 0) {
    return bad('包含活动补贴参考时，请设置大于 0 的招募名额以便估算参考总额');
  }

  const allowedMethods = parsePayoutMethods(body.allowed_payout_methods);
  const allowanceBudget = computeAllowanceBudgetCents(
    allowanceType,
    allowanceAmount,
    capacity,
    body.start_at as string,
    body.end_at as string,
  );

  const db = getDb();
  const isPublishing = requestedStatus !== 'draft';
  const requestedOrgId = optionalText(body.organization_id, 64);

  // Resolve organization & check KYC + org approval gates when publishing
  let organizationId: string | null = requestedOrgId ?? null;
  let orgDisplayName = organizer;

  if (session.role === 'organizer') {
    const userRow = db
      .prepare('SELECT kyc_status FROM users WHERE id = ?')
      .get(session.uid) as { kyc_status: string } | undefined;

    if (isPublishing && userRow?.kyc_status !== 'verified') {
      return bad('发布正式活动需先完成实名认证与人脸核验（当前可先保存为草稿）', 403);
    }

    const org = organizationId
      ? (db
          .prepare('SELECT id, name, status, owner_user_id FROM organizations WHERE id = ? AND owner_user_id = ?')
          .get(organizationId, session.uid) as
          | { id: string; name: string; status: string; owner_user_id: string }
          | undefined)
      : (db
          .prepare("SELECT id, name, status, owner_user_id FROM organizations WHERE owner_user_id = ? ORDER BY CASE WHEN status = 'approved' THEN 0 ELSE 1 END, created_at DESC LIMIT 1")
          .get(session.uid) as { id: string; name: string; status: string; owner_user_id: string } | undefined);

    if (organizationId && !org) {
      return bad('所选组织不存在或不属于当前账号', 403);
    }
    if (isPublishing && (!org || org.status !== 'approved')) {
      return bad('组织入驻审核通过后才可发布正式活动（当前可先保存为草稿）', 403);
    }
    if (org) {
      organizationId = org.id;
      if (!orgDisplayName) orgDisplayName = org.name;
    }
  } else if (organizationId) {
    const org = db.prepare('SELECT id, name FROM organizations WHERE id = ?').get(organizationId) as
      | { id: string; name: string }
      | undefined;
    if (!org) return bad('未找到所选组织', 404);
    if (!orgDisplayName) orgDisplayName = org.name;
  } else {
    const adminOrg = db
      .prepare("SELECT id, name FROM organizations WHERE owner_user_id = ? AND status = 'approved' LIMIT 1")
      .get(session.uid) as { id: string; name: string } | undefined;
    if (adminOrg) organizationId = adminOrg.id;
  }

  // Enforce global single-event and per-organization total participant limits
  const capRes = checkEventCapacityLimits(db, {
    organizationId,
    capacity,
    isPublishing,
  });
  if (!capRes.ok) return bad(capRes.error, capRes.status);

  let finalStatus: EventStatus = requestedStatus;
  if (session.role === 'organizer') {
    const requireReview = getBoolSetting(db, 'event_require_review', false);
    if (requestedStatus !== 'draft' && (requireReview || requestedStatus === 'pending_review')) {
      finalStatus = 'pending_review';
    } else if (requestedStatus === 'rejected') {
      finalStatus = 'pending_review';
    }
  }

  const id = uid('e');
  const qrSecret = randomBytes(16).toString('hex');
  db.transaction(() => {
    db.prepare(
      `INSERT INTO events (
        id, title, summary, description, category, location, city, start_at, end_at,
        capacity, cover_color, status, requirements, organizer, owner_user_id, organization_id, require_kyc,
        checkin_required, geofence_enabled, checkin_lat, checkin_lng, checkin_radius_m, checkin_qr_secret,
        allowance_type, allowance_amount, allowance_budget, allowance_note, allowed_payout_methods
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      title,
      summary ?? null,
      description ?? null,
      category,
      location ?? null,
      city ?? null,
      body.start_at,
      body.end_at,
      capacity,
      coverColor || categoryColor(category, db),
      finalStatus,
      requirements ?? null,
      orgDisplayName ?? session.name,
      session.uid,
      organizationId,
      requireKyc,
      checkinRequired,
      geofenceEnabled,
      checkinLat,
      checkinLng,
      checkinRadiusM,
      qrSecret,
      allowanceType,
      allowanceAmount,
      allowanceBudget,
      allowanceNote ?? null,
      JSON.stringify(allowedMethods),
    );
    logActivity(db, 'event', `发布活动 ${title}${finalStatus === 'pending_review' ? '（待审核）' : ''}`, session.name);
    recordAuditLog(db, {
      actorId: session.uid,
      actorRole: session.role,
      actorName: session.name,
      action: 'event.create',
      targetType: 'event',
      targetId: id,
      ip: getClientIp(req),
      payload: { title, status: finalStatus, organizationId, requireKyc, capacity },
    });
  }).immediate();

  return ok({ id, status: finalStatus, allowance_budget: allowanceBudget }, { status: 201 });
}
