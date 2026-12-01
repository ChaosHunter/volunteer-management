import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import type { Session } from './types';

const SECRET = process.env.VMS_SECRET || 'vms-dev-secret-change-in-production';
export const COOKIE_NAME = 'vms_session';
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 days

function b64(input: string): string {
  return Buffer.from(input, 'utf8').toString('base64url');
}
function sign(payloadB64: string): string {
  return createHmac('sha256', SECRET).update(payloadB64).digest('base64url');
}

export function createToken(session: Session): string {
  const payload = b64(JSON.stringify(session));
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
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Session;
  } catch {
    return null;
  }
}

export async function getSession(): Promise<Session | null> {
  const store = await cookies();
  return verifyToken(store.get(COOKIE_NAME)?.value);
}

export { roleLabel } from './roles';
