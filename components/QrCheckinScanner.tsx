'use client';

import { useEffect, useRef, useState } from 'react';
import { haversineMeters } from '@/lib/geo';

interface QrCheckinScannerProps {
  mode: 'checkin' | 'checkout';
  registrationId: string;
  eventTitle: string;
  checkinRequired: boolean;
  geofenceEnabled: boolean;
  eventLat: number | null;
  eventLng: number | null;
  radiusM: number;
  onSuccess: (msg: string) => void;
  onClose: () => void;
}

export function QrCheckinScanner({
  mode,
  registrationId,
  eventTitle,
  checkinRequired,
  geofenceEnabled,
  eventLat,
  eventLng,
  radiusM,
  onSuccess,
  onClose,
}: QrCheckinScannerProps) {
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [locError, setLocError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  const [qrToken, setQrToken] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  function fetchGps() {
    if (!navigator.geolocation) {
      setLocError('当前浏览器不支持定位');
      return;
    }
    setLocating(true);
    setLocError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(Number(pos.coords.latitude.toFixed(6)));
        setLng(Number(pos.coords.longitude.toFixed(6)));
        setAccuracy(Math.round(pos.coords.accuracy));
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        setLocError(err.message || '无法获取定位，请检查定位权限');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  }

  useEffect(() => {
    fetchGps();
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  async function startCamera() {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('当前环境不支持摄像头扫码（需 HTTPS 或 localhost），请手动粘贴二维码内容');
      return;
    }
    try {
      const jsQR = (await import('jsqr')).default;
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      const tick = () => {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(imgData.data, imgData.width, imgData.height);
            if (code?.data) {
              setQrToken(code.data);
              stopCamera();
              return;
            }
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      setCameraError('无法打开摄像头，请授权相机权限或手动粘贴签到码内容');
    }
  }

  function stopCamera() {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraActive(false);
  }

  const distanceM =
    lat !== null && lng !== null && eventLat !== null && eventLng !== null
      ? Math.round(haversineMeters(eventLat, eventLng, lat, lng))
      : null;
  const inRange = distanceM !== null ? distanceM <= radiusM : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError(null);
    try {
      const endpoint = mode === 'checkin' ? '/api/portal/checkin' : '/api/portal/checkout';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          registration_id: registrationId,
          lat,
          lng,
          accuracy,
          coord_system: 'wgs84',
          qr_token: qrToken.trim() || null,
          client_ts: Date.now(),
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || '操作失败');
      onSuccess(
        mode === 'checkin'
          ? `签到成功（方式：${d.method ?? '已验证'}）`
          : `签退成功，本次核算时长 ${d.hours ?? 0} 小时`,
      );
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={submit} style={{ display: 'grid', gap: 14 }}>
      <div className="panel" style={{ padding: 12, background: 'var(--raised)' }}>
        <div style={{ fontWeight: 600, fontSize: 14 }}>{eventTitle}</div>
        <div className="count-note" style={{ marginTop: 4 }}>
          {checkinRequired
            ? geofenceEnabled
              ? `本场开启了强制签到与区域限制（半径 ${radiusM} 米）：可定位签到、扫打印码+定位，或扫现场屏幕动态码。`
              : '本场开启了强制签到（无地理围栏限制），可直接确认或扫码打卡。'
            : '本场未开启强制签到，可直接自助记录出勤时间。'}
        </div>
      </div>

      <div className="panel" style={{ padding: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <strong style={{ fontSize: 13 }}>当前位置信息 (WGS-84)</strong>
          <button type="button" className="btn btn-sm" onClick={fetchGps} disabled={locating}>
            {locating ? '定位中…' : '重新定位'}
          </button>
        </div>
        {lat !== null && lng !== null ? (
          <div style={{ fontSize: 12, color: 'var(--muted)' }} className="num">
            坐标：{lat}, {lng} · 精度 ±{accuracy ?? '—'} 米
            {distanceM !== null ? (
              <div style={{ marginTop: 4, color: inRange ? 'var(--positive)' : 'var(--negative)', fontWeight: 500 }}>
                距离签到中心约 {distanceM} 米（{inRange ? '在签到范围内' : `超出 ${radiusM} 米范围`}）
              </div>
            ) : null}
          </div>
        ) : (
          <div style={{ fontSize: 12, color: locError ? 'var(--negative)' : 'var(--muted)' }}>
            {locError ?? '正在请求定位权限…'}
          </div>
        )}
      </div>

      <div className="panel" style={{ padding: 12, display: 'grid', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ fontSize: 13 }}>二维码核验（可选 / 扫现场码）</strong>
          {!cameraActive ? (
            <button type="button" className="btn btn-sm" onClick={startCamera}>
              打开摄像头扫码
            </button>
          ) : (
            <button type="button" className="btn btn-sm" onClick={stopCamera}>
              关闭摄像头
            </button>
          )}
        </div>
        {cameraActive ? (
          <div>
            <video ref={videoRef} style={{ width: '100%', maxHeight: 220, borderRadius: 6, background: '#000' }} muted playsInline />
            <canvas ref={canvasRef} style={{ display: 'none' }} />
          </div>
        ) : null}
        {cameraError ? <div style={{ fontSize: 12, color: 'var(--warning)' }}>{cameraError}</div> : null}
        <input
          className="input"
          placeholder="扫码后自动填入，或手动粘贴签到码内容（v1:static:... / v1:dyn:...）"
          value={qrToken}
          onChange={(e) => setQrToken(e.target.value)}
        />
      </div>

      {submitError ? (
        <p className="form-error" role="alert">
          {submitError}
        </p>
      ) : null}

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <button type="button" className="btn" onClick={onClose}>
          取消
        </button>
        <button type="submit" className="btn primary" disabled={submitting}>
          {submitting ? '提交中…' : mode === 'checkin' ? '确认签到' : '确认签退并核算时长'}
        </button>
      </div>
    </form>
  );
}
