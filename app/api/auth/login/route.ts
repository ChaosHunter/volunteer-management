import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { verifyPassword } from '@/lib/password';
import { createToken, COOKIE_NAME, sessionCookieOptions } from '@/lib/auth';
import { bad, readJson } from '@/lib/api-helpers';
import type { Session } from '@/lib/types';

export async function POST(req: Request) {
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');
  const email = String(body.email ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');
  if (!email || !password) return bad('请输入邮箱和密码');
  if (email.length > 254 || password.length > 200) return bad('邮箱或密码不正确', 401);

  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE lower(email) = ?').get(email) as
    | { id: string; name: string; email: string; password_hash: string; role: Session['role'] }
    | undefined;

  if (!user || !verifyPassword(password, user.password_hash)) return bad('邮箱或密码不正确', 401);
  if (user.role !== 'admin' && user.role !== 'organizer' && user.role !== 'volunteer') {
    return bad('账号角色异常，请联系管理员', 403);
  }

  const session: Session = { uid: user.id, name: user.name, email: user.email, role: user.role };
  const res = NextResponse.json({ ok: true, session });
  res.cookies.set(COOKIE_NAME, createToken(session), sessionCookieOptions(req));
  return res;
}
