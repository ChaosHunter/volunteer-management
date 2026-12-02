import { createHmac, timingSafeEqual } from 'node:crypto';

const DYNAMIC_WINDOW_MS = 60_000;

function hmacHex(secret: string, data: string): string {
  return createHmac('sha256', secret).update(data).digest('hex').slice(0, 24);
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export function createStaticCheckinToken(eventId: string, secret: string): string {
  const sig = hmacHex(secret, `static:${eventId}`);
  return `v1:static:${eventId}:${sig}`;
}

export function createDynamicCheckinToken(eventId: string, secret: string, nowMs = Date.now()): string {
  const slice = Math.floor(nowMs / DYNAMIC_WINDOW_MS);
  const sig = hmacHex(secret, `dyn:${eventId}:${slice}`);
  return `v1:dyn:${eventId}:${slice}:${sig}`;
}

export interface QrVerifyResult {
  valid: boolean;
  mode: 'static' | 'dynamic' | null;
  reason?: string;
}

export function verifyCheckinToken(
  token: string,
  eventId: string,
  secret: string,
  nowMs = Date.now(),
): QrVerifyResult {
  const trimmed = token.trim();
  const parts = trimmed.split(':');
  if (parts[0] !== 'v1') return { valid: false, mode: null, reason: '二维码格式不支持' };

  if (parts[1] === 'static' && parts.length === 4) {
    const [, , targetEventId, sig] = parts;
    if (targetEventId !== eventId) return { valid: false, mode: 'static', reason: '二维码与当前活动不匹配' };
    const expected = hmacHex(secret, `static:${eventId}`);
    if (!safeEqual(sig, expected)) return { valid: false, mode: 'static', reason: '静态签到码签名无效' };
    return { valid: true, mode: 'static' };
  }

  if (parts[1] === 'dyn' && parts.length === 5) {
    const [, , targetEventId, sliceStr, sig] = parts;
    if (targetEventId !== eventId) return { valid: false, mode: 'dynamic', reason: '动态签到码与当前活动不匹配' };
    const slice = Number(sliceStr);
    if (!Number.isInteger(slice)) return { valid: false, mode: 'dynamic', reason: '动态签到码时间片无效' };
    const curSlice = Math.floor(nowMs / DYNAMIC_WINDOW_MS);
    if (slice < curSlice - 1 || slice > curSlice + 1) {
      return { valid: false, mode: 'dynamic', reason: '动态签到码已过期，请重新扫描现场二维码' };
    }
    const expected = hmacHex(secret, `dyn:${eventId}:${slice}`);
    if (!safeEqual(sig, expected)) return { valid: false, mode: 'dynamic', reason: '动态签到码签名无效' };
    return { valid: true, mode: 'dynamic' };
  }

  return { valid: false, mode: null, reason: '无法识别的签到二维码' };
}
