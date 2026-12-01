import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import type { Session } from './types';

const SECRET = process.env.VMS_SECRET || 'vms-dev-secret-change-in-production';
export const COOKIE_NAME = 'vms_session';
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 days

if (
  process.env.NODE_ENV === 'production' &&
  !process.env.VMS_SECRET &&
  process.env.NEXT_PHASE !== 'phase-production-build'
) {
  console.warn('[vms] VMS_SECRET 未设置，正在使用不安全的开发默认密钥；生产环境请务必配置。');
}

interface TokenPayload extends Session {
  exp: number;
}

function b64(input: string): string {
  return Buffer.from(input, 'utf8').toString('base64url');
}
function sign(payloadB64: string): string {
  return createHmac('sha256', SECRET).update(payloadB64).digest('base64url');
}

export function createToken(session: Session): string {
  const payload = b64(
    JSON.stringify({ ...session, exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE } satisfies TokenPayload),
  );
  return `${payload}.${sign(payload)}`;
}

export function verifyToken(token: string | undefined | null): Session | null {
  if (!token) return null;
  const idx = token.lastIndexOf('.');
  if (idx <= 0) return null;
  const payload = token.slice(0, idx);
  const mac = token.slice(idx + 1);
  const expected = sign(payload);
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Partial<TokenPayload>;
    if (!parsed || typeof parsed.uid !== 'string' || typeof parsed.name !== 'string') return null;
    if (typeof parsed.email !== 'string') return null;
    if (parsed.role !== 'admin' && parsed.role !== 'organizer' && parsed.role !== 'volunteer') return null;
    if (typeof parsed.exp !== 'number' || parsed.exp <= Math.floor(Date.now() / 1000)) return null;
    return { uid: parsed.uid, name: parsed.name, email: parsed.email, role: parsed.role };
  } catch {
    return null;
  }
}

/** True when the request reached the app over HTTPS (directly or via a trusted proxy). */
export function isSecureRequest(req: Request): boolean {
  const forwarded = req.headers.get('x-forwarded-proto');
  if (forwarded) return forwarded.split(',')[0]?.trim().toLowerCase() === 'https';
  return new URL(req.url).protocol === 'https:';
}

export function sessionCookieOptions(req: Request) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: isSecureRequest(req),
    path: '/',
    maxAge: SESSION_MAX_AGE,
  };
}

export async function getSession(): Promise<Session | null> {
  const store = await cookies();
  return verifyToken(store.get(COOKIE_NAME)?.value);
}

export { roleLabel } from './roles';
