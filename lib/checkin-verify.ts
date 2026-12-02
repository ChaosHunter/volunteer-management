import type Database from 'better-sqlite3';
import { computeNormalizedDistance, haversineMeters, isValidCoord } from './geo';
import { verifyCheckinToken } from './qr';
import { getIntSetting } from './settings';
import { recordAuditLog } from './audit';

export interface SelfCheckinPayload {
  lat?: number | null;
  lng?: number | null;
  accuracy?: number | null;
  coordSystem?: 'wgs84' | 'gcj02';
  qrToken?: string | null;
  clientTs?: number | null;
}

export interface CheckinEventRow {
  id: string;
  title: string;
  start_at: string;
  end_at: string;
  status: string;
  checkin_required: number;
  geofence_enabled: number;
  checkin_lat: number | null;
  checkin_lng: number | null;
  checkin_radius_m: number;
  checkin_qr_secret: string | null;
}

export interface VerifiedCheckinResult {
  ok: true;
  method: string;
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  distanceMeters: number | null;
}

export function verifySelfLocationAndQr(
  db: Database.Database,
  params: {
    volunteerId: string;
    volunteerName: string;
    event: CheckinEventRow;
    payload: SelfCheckinPayload;
    ip?: string | null;
  },
): VerifiedCheckinResult | { ok: false; error: string; status: number } {
  const { volunteerId, volunteerName, event, payload, ip } = params;
  const nowMs = Date.now();

  if (payload.clientTs !== undefined && payload.clientTs !== null) {
    if (!Number.isFinite(payload.clientTs) || Math.abs(nowMs - payload.clientTs) > 5 * 60_000) {
      return { ok: false, error: '设备时间与服务器偏差过大，请校准系统时间后重试', status: 400 };
    }
  }

  let qrMode: 'static' | 'dynamic' | null = null;
  if (payload.qrToken && payload.qrToken.trim()) {
    if (!event.checkin_qr_secret) {
      return { ok: false, error: '活动签到码未配置', status: 500 };
    }
    const qrRes = verifyCheckinToken(payload.qrToken, event.id, event.checkin_qr_secret, nowMs);
    if (!qrRes.valid) {
      return { ok: false, error: qrRes.reason ?? '签到二维码无效', status: 400 };
    }
    qrMode = qrRes.mode;
  }

  const hasCoord = isValidCoord(payload.lat, payload.lng);
  const coordSys = payload.coordSystem === 'gcj02' ? 'gcj02' : 'wgs84';
  const maxAcc = getIntSetting(db, 'checkin_max_accuracy_m', 500, 50, 5000);
  const accuracy =
    payload.accuracy !== undefined && payload.accuracy !== null && Number.isFinite(Number(payload.accuracy))
      ? Number(payload.accuracy)
      : null;

  // Enforce GPS geofence when geofence is enabled & mandatory, unless verified via live dynamic screen QR
  const needsGeofence = event.checkin_required === 1 && event.geofence_enabled === 1 && qrMode !== 'dynamic';

  if (needsGeofence) {
    if (!isValidCoord(event.checkin_lat, event.checkin_lng)) {
      return { ok: false, error: '活动尚未配置签到中心坐标，请联系组织者', status: 400 };
    }
    if (!hasCoord) {
      return {
        ok: false,
        error: qrMode === 'static' ? '扫描打印二维码需同时授权定位，请开启定位权限后重试' : '请授权获取当前位置后再签到',
        status: 400,
      };
    }
    if (accuracy !== null && (accuracy <= 0 || accuracy > maxAcc)) {
      return {
        ok: false,
        error: `当前定位精度异常（误差 ${Math.round(accuracy)}m，要求 ≤ ${maxAcc}m），请到开阔处使用 GPS 重试`,
        status: 400,
      };
    }
  }

  let wgsLat: number | null = null;
  let wgsLng: number | null = null;
  let distanceMeters: number | null = null;

  if (hasCoord) {
    if (isValidCoord(event.checkin_lat, event.checkin_lng)) {
      const norm = computeNormalizedDistance(
        event.checkin_lat as number,
        event.checkin_lng as number,
        payload.lat as number,
        payload.lng as number,
        coordSys,
      );
      wgsLat = norm.wgsLat;
      wgsLng = norm.wgsLng;
      distanceMeters = norm.distanceMeters;
    } else {
      const norm = computeNormalizedDistance(
        payload.lat as number,
        payload.lng as number,
        payload.lat as number,
        payload.lng as number,
        coordSys,
      );
      wgsLat = norm.wgsLat;
      wgsLng = norm.wgsLng;
    }

    // Velocity anti-spoofing check against last recorded location
    const prev = db
      .prepare(
        `SELECT COALESCE(checkout_lat, checkin_lat) AS prev_lat,
                COALESCE(checkout_lng, checkin_lng) AS prev_lng,
                COALESCE(checked_out_at, checked_in_at) AS prev_at
         FROM registrations
         WHERE volunteer_id = ?
           AND (checkin_lat IS NOT NULL OR checkout_lat IS NOT NULL)
         ORDER BY COALESCE(checked_out_at, checked_in_at) DESC
         LIMIT 1`,
      )
      .get(volunteerId) as { prev_lat: number | null; prev_lng: number | null; prev_at: string | null } | undefined;

    if (prev && isValidCoord(prev.prev_lat, prev.prev_lng) && prev.prev_at) {
      const prevMs = Date.parse(prev.prev_at);
      const elapsedHours = (nowMs - prevMs) / 3600000;
      if (!Number.isNaN(prevMs) && elapsedHours > 0 && elapsedHours < 24) {
        const distM = haversineMeters(prev.prev_lat as number, prev.prev_lng as number, wgsLat, wgsLng);
        const speedKmh = distM / 1000 / elapsedHours;
        if (distM > 5000 && speedKmh > 300) {
          recordAuditLog(db, {
            actorId: volunteerId,
            actorRole: 'volunteer',
            actorName: volunteerName,
            action: 'checkin.velocity_anomaly',
            targetType: 'event',
            targetId: event.id,
            reason: `跨点速度 ${Math.round(speedKmh)} km/h`,
            ip: ip ?? null,
            payload: { distM: Math.round(distM), elapsedHours, wgsLat, wgsLng },
          });
          return {
            ok: false,
            error: '检测到异常定位位移，怀疑使用了虚拟定位；请关闭后重试或联系现场组织者核验',
            status: 403,
          };
        }
      }
    }
  }

  if (needsGeofence && distanceMeters !== null && distanceMeters > event.checkin_radius_m) {
    return {
      ok: false,
      error: `当前距离活动签到点约 ${distanceMeters} 米，超出允许范围（${event.checkin_radius_m} 米）`,
      status: 403,
    };
  }

  const method =
    qrMode === 'dynamic'
      ? 'qr_dynamic'
      : qrMode === 'static'
        ? hasCoord
          ? 'qr_static+gps'
          : 'qr_static'
        : hasCoord
          ? 'geofence'
          : 'self_button';

  return {
    ok: true,
    method,
    lat: wgsLat,
    lng: wgsLng,
    accuracy,
    distanceMeters,
  };
}
