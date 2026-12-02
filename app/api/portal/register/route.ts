import { NextResponse } from 'next/server';
import { getDb, uid, logActivity } from '@/lib/db';
import { hashPassword } from '@/lib/password';
import { createToken, COOKIE_NAME, sessionCookieOptions } from '@/lib/auth';
import { bad, readJson, isUniqueViolation, cleanText, optionalText } from '@/lib/api-helpers';
import type { Session } from '@/lib/types';

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((v): v is string => typeof v === 'string')
    .slice(0, 20)
    .map((s) => s.trim().slice(0, 50))
    .filter(Boolean);
}

export async function POST(req: Request) {
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');

  const name = cleanText(body.name, 100);
  const email = String(body.email ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');
  if (!name) return bad('请填写姓名');
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return bad('请填写有效邮箱');
  if (password.length < 6 || password.length > 200) return bad('密码至少 6 位');

  const phone = optionalText(body.phone, 50);
  const city = optionalText(body.city, 50);
  const org = optionalText(body.org, 100);
  const title = optionalText(body.title, 100);
  if ([phone, city, org, title].includes(undefined)) return bad('注册信息格式不正确');

  const db = getDb();
  const setting = db.prepare("SELECT value FROM settings WHERE key = 'allow_self_register'").get() as
    | { value: string }
    | undefined;
  if (setting?.value === 'false') return bad('当前未开放自助注册', 403);

  const exists = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(email);
  if (exists) return bad('该邮箱已注册，请直接登录', 409);

  const userId = uid('u');
  const volId = uid('v');
  const passwordHash = hashPassword(password);
  try {
    db.transaction(() => {
      db.prepare('INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)').run(
        userId,
        name,
        email,
        passwordHash,
        'volunteer',
      );
      db.prepare(
        `INSERT INTO volunteers (id, name, email, phone, city, org, title, skills, interests, status, user_id, joined_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, date('now'))`,
      ).run(
        volId,
        name,
        email,
        phone ?? null,
        city ?? null,
        org ?? null,
        title ?? null,
        JSON.stringify(stringList(body.skills)),
        JSON.stringify(stringList(body.interests)),
        userId,
      );
      logActivity(db, 'volunteer', `新参与者自助注册 ${name}`, name);
    }).immediate();
  } catch (error) {
    if (isUniqueViolation(error)) return bad('该邮箱已注册，请直接登录', 409);
    throw error;
  }

  const session: Session = { uid: userId, name, email, role: 'volunteer' };
  const res = NextResponse.json({ ok: true, session });
  res.cookies.set(COOKIE_NAME, createToken(session), sessionCookieOptions(req));
  return res;
}
