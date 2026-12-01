import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { verifyPassword } from '@/lib/password';
import { createToken, COOKIE_NAME, SESSION_MAX_AGE } from '@/lib/auth';
import { bad } from '@/lib/api-helpers';
import type { Session } from '@/lib/types';

export async function POST(req: Request) {
  let body: { email?: string; password?: string };
  try {
    body = await req.json();
  } catch {
    return bad('请求格式错误');
  }
  const email = (body.email || '').trim().toLowerCase();
  const password = body.password || '';
  if (!email || !password) return bad('请输入邮箱和密码');

  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE lower(email) = ?').get(email) as
    | { id: string; name: string; email: string; password_hash: string; role: Session['role'] }
    | undefined;

  if (!user || !verifyPassword(password, user.password_hash)) return bad('邮箱或密码不正确', 401);

  const session: Session = { uid: user.id, name: user.name, email: user.email, role: user.role };
  const res = NextResponse.json({ ok: true, session });
  res.cookies.set(COOKIE_NAME, createToken(session), {
    httpOnly: true,
    sameSite: 'lax',
    secure: new URL(req.url).protocol === 'https:',
    path: '/',
    maxAge: SESSION_MAX_AGE,
  });
  return res;
}
