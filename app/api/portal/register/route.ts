import { NextResponse } from 'next/server';
import { getDb, uid, logActivity } from '@/lib/db';
import { hashPassword } from '@/lib/password';
import { createToken, COOKIE_NAME, SESSION_MAX_AGE } from '@/lib/auth';
import { bad } from '@/lib/api-helpers';
import type { Session } from '@/lib/types';

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return bad('请求格式错误'); }

  const name = String(body.name || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  if (!name) return bad('请填写姓名');
  if (!email || !email.includes('@')) return bad('请填写有效邮箱');
  if (password.length < 6) return bad('密码至少 6 位');

  const db = getDb();
  const exists = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(email);
  if (exists) return bad('该邮箱已注册，请直接登录', 409);

  const userId = uid('u');
  const volId = uid('v');
  const run = db.transaction(() => {
    db.prepare('INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)').run(
      userId, name, email, hashPassword(password), 'volunteer',
    );
    db.prepare(
      `INSERT INTO volunteers (id, name, email, phone, city, org, title, skills, interests, status, user_id, joined_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, date('now'))`,
    ).run(
      volId, name, email,
      body.phone ? String(body.phone) : null,
      body.city ? String(body.city) : null,
      body.org ? String(body.org) : null,
      body.title ? String(body.title) : null,
      JSON.stringify(Array.isArray(body.skills) ? body.skills : []),
      JSON.stringify(Array.isArray(body.interests) ? body.interests : []),
      userId,
    );
    logActivity(db, 'volunteer', `新志愿者自助注册 ${name}`, name);
  });
  run();

  const session: Session = { uid: userId, name, email, role: 'volunteer' };
  const res = NextResponse.json({ ok: true, session });
  res.cookies.set(COOKIE_NAME, createToken(session), {
    httpOnly: true, sameSite: 'lax', path: '/', maxAge: SESSION_MAX_AGE,
    secure: new URL(req.url).protocol === 'https:',
  });
  return res;
}
