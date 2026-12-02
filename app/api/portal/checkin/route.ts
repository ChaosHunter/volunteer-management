import { getDb, logActivity } from '@/lib/db';
import { requireAuth, ok, bad, readJson } from '@/lib/api-helpers';
import { getOwnVolunteer } from '@/lib/volunteer';
import { verifySelfLocationAndQr, type CheckinEventRow } from '@/lib/checkin-verify';
import { getClientIp } from '@/lib/audit';

export async function POST(req: Request) {
  const session = await requireAuth();
  if (!session) return bad('请先登录', 401);
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');

  const regId = String(body.registration_id ?? '').trim();
  const eventIdInput = String(body.event_id ?? '').trim();
  if (!regId && !eventIdInput) return bad('缺少报名记录或活动信息');

  const db = getDb();
  const own = getOwnVolunteer(db, session.uid);
  if (!own) return bad('未找到你的参与者档案', 404);

  const reg = (
    regId
      ? db.prepare('SELECT * FROM registrations WHERE id = ? AND volunteer_id = ?').get(regId, own.id)
      : db
          .prepare("SELECT * FROM registrations WHERE event_id = ? AND volunteer_id = ? AND status = 'approved'")
          .get(eventIdInput, own.id)
  ) as
    | {
        id: string;
        event_id: string;
        volunteer_id: string;
        status: string;
        checked_in_at: string | null;
      }
    | undefined;

  if (!reg) return bad('未找到有效的报名记录', 404);
  if (reg.status !== 'approved') return bad('仅审核通过的报名可签到', 409);
  if (reg.checked_in_at) return ok({ ok: true, checked_in_at: reg.checked_in_at, already: true });

  const event = db
    .prepare(
      `SELECT id, title, start_at, end_at, status, checkin_required, geofence_enabled,
              checkin_lat, checkin_lng, checkin_radius_m, checkin_qr_secret
       FROM events WHERE id = ?`,
    )
    .get(reg.event_id) as CheckinEventRow | undefined;
  if (!event) return bad('活动不存在', 404);
  if (event.status === 'cancelled' || event.status === 'rejected' || event.status === 'draft') {
    return bad('当前活动不可签到', 409);
  }

  // Time window check when mandatory checkin is enabled: allow 30m before start up to 60m after end
  if (event.checkin_required === 1) {
    const now = Date.now();
    const startMs = Date.parse(event.start_at);
    const endMs = Date.parse(event.end_at);
    if (!Number.isNaN(startMs) && now < startMs - 30 * 60_000) {
      return bad('未到签到时间（最早于活动开始前 30 分钟开放签到）', 400);
    }
    if (!Number.isNaN(endMs) && now > endMs + 60 * 60_000) {
      return bad('已超过活动签到截止时间，请联系组织者处理', 400);
    }
  }

  const verify = verifySelfLocationAndQr(db, {
    volunteerId: own.id,
    volunteerName: own.name,
    event,
    payload: {
      lat: body.lat !== undefined && body.lat !== null ? Number(body.lat) : null,
      lng: body.lng !== undefined && body.lng !== null ? Number(body.lng) : null,
      accuracy: body.accuracy !== undefined && body.accuracy !== null ? Number(body.accuracy) : null,
      coordSystem: body.coord_system === 'gcj02' ? 'gcj02' : 'wgs84',
      qrToken: typeof body.qr_token === 'string' ? body.qr_token : null,
      clientTs: body.client_ts !== undefined ? Number(body.client_ts) : null,
    },
    ip: getClientIp(req),
  });

  if (!verify.ok) return bad(verify.error, verify.status);

  const nowIso = new Date().toISOString();
  db.transaction(() => {
    db.prepare(
      `UPDATE registrations
       SET checked_in_at = ?, checkin_lat = ?, checkin_lng = ?, checkin_accuracy = ?, checkin_method = ?
       WHERE id = ?`,
    ).run(nowIso, verify.lat, verify.lng, verify.accuracy, verify.method, reg.id);
    logActivity(db, 'checkin', `${own.name} 自助签到「${event.title}」（${verify.method}）`, own.name);
  }).immediate();

  return ok({
    ok: true,
    checked_in_at: nowIso,
    method: verify.method,
    distance_m: verify.distanceMeters,
  });
}
