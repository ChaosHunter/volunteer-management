import { getDb, logActivity } from '@/lib/db';
import { requireAuth, ok, bad, readJson } from '@/lib/api-helpers';
import { getOwnVolunteer } from '@/lib/volunteer';
import { getHoursRound } from '@/lib/settings';
import { upsertCheckoutHours } from '@/lib/hours';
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
        checked_out_at: string | null;
        hours: number;
      }
    | undefined;

  if (!reg) return bad('未找到有效的报名记录', 404);
  if (reg.status !== 'approved') return bad('该报名不可签退', 409);
  if (!reg.checked_in_at) return bad('请先完成签到后再签退', 400);
  if (reg.checked_out_at) {
    return ok({ ok: true, checked_out_at: reg.checked_out_at, hours: reg.hours, already: true });
  }

  const event = db
    .prepare(
      `SELECT id, title, start_at, end_at, status, checkin_required, geofence_enabled,
              checkin_lat, checkin_lng, checkin_radius_m, checkin_qr_secret
       FROM events WHERE id = ?`,
    )
    .get(reg.event_id) as CheckinEventRow | undefined;
  if (!event) return bad('活动不存在', 404);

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

  const now = new Date();
  const checkIn = new Date(reg.checked_in_at);
  const increment = getHoursRound(db);
  let hours = (now.getTime() - checkIn.getTime()) / 3600000;
  hours = Math.max(0, Math.min(24, Math.round(hours / increment) * increment));
  if (hours === 0) hours = increment;

  const dateStr = checkIn.toISOString().slice(0, 10);

  db.transaction(() => {
    db.prepare(
      `UPDATE registrations
       SET checked_out_at = ?, hours = ?, checkout_lat = ?, checkout_lng = ?, checkout_accuracy = ?, checkout_method = ?
       WHERE id = ?`,
    ).run(now.toISOString(), hours, verify.lat, verify.lng, verify.accuracy, verify.method, reg.id);

    upsertCheckoutHours(db, {
      registrationId: reg.id,
      volunteerId: own.id,
      eventId: event.id,
      title: event.title,
      hours,
      date: dateStr,
    });
    logActivity(db, 'checkout', `${own.name} 自助签退「${event.title}」，计 ${hours} 时`, own.name);
  }).immediate();

  return ok({
    ok: true,
    checked_out_at: now.toISOString(),
    hours,
    method: verify.method,
    distance_m: verify.distanceMeters,
  });
}
