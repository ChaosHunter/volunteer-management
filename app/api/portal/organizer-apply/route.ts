import { NextResponse } from 'next/server';
import { getDb, uid, logActivity } from '@/lib/db';
import { getSession, createToken, COOKIE_NAME, sessionCookieOptions } from '@/lib/auth';
import { hashPassword } from '@/lib/password';
import { bad, readJson, cleanText, optionalText, isOneOf, isUniqueViolation } from '@/lib/api-helpers';
import { submitUserKyc } from '@/lib/kyc';
import { checkOrgCreationLimits, runOrgAutoReview } from '@/lib/org-onboarding';
import { getClientIp, recordAuditLog } from '@/lib/audit';
import type { OrgType, Session } from '@/lib/types';

const ORG_TYPES: readonly OrgType[] = ['enterprise', 'club', 'personal', 'other'];
const ID_TYPES = ['id_card', 'passport', 'other'] as const;

/**
 * One-stop organizer onboarding:
 * Supports both new user registration + KYC + org creation in one flow,
 * and existing logged-in participant upgrading to organizer.
 */
export async function POST(req: Request) {
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');

  const existingSession = await getSession();
  const db = getDb();

  // Org fields
  const orgName = cleanText(body.org_name, 100);
  if (!orgName) return bad('请填写组织/主办方名称');
  const orgType: OrgType = 'org_type' in body ? (body.org_type as OrgType) : 'club';
  if (!isOneOf(orgType, ORG_TYPES)) return bad('组织类型不正确');
  const contactName = cleanText(body.contact_name, 50);
  const contactPhone = cleanText(body.contact_phone, 30);
  if (!contactName || !contactPhone) return bad('请填写联系人姓名与联系电话');
  const contactEmail = optionalText(body.contact_email, 254);
  const city = optionalText(body.city, 50);
  const licenseNo = optionalText(body.license_no, 64);
  const description = optionalText(body.description, 2000);
  if ([contactEmail, city, licenseNo, description].includes(undefined)) return bad('组织资料格式不正确');

  // Optional KYC fields
  const realName = optionalText(body.real_name, 50);
  const idNumber = optionalText(body.id_number, 32);
  const idType = 'id_type' in body ? body.id_type : 'id_card';
  if ((realName || idNumber) && !isOneOf(idType, ID_TYPES)) return bad('证件类型不正确');

  let userId: string;
  let userName: string;
  let userEmail: string;
  let nextRole: Session['role'] = 'organizer';

  if (existingSession) {
    userId = existingSession.uid;
    userName = existingSession.name;
    userEmail = existingSession.email;
    nextRole = existingSession.role === 'admin' ? 'admin' : 'organizer';
  } else {
    const name = cleanText(body.name, 100) ?? contactName;
    const email = String(body.email ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return bad('请填写有效登录邮箱');
    }
    if (password.length < 6 || password.length > 200) return bad('登录密码至少 6 位');

    const exists = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(email);
    if (exists) return bad('该邮箱已注册，请先登录后再提交组织入驻', 409);

    userId = uid('u');
    userName = name;
    userEmail = email;
    try {
      db.prepare('INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)').run(
        userId,
        userName,
        userEmail,
        hashPassword(password),
        'organizer',
      );
    } catch (error) {
      if (isUniqueViolation(error)) return bad('该邮箱已注册，请直接登录', 409);
      throw error;
    }
  }

  // Run KYC if submitted
  if (realName && idNumber) {
    const kycRes = submitUserKyc(db, {
      userId,
      actorRole: nextRole,
      input: {
        realName,
        idType: idType as 'id_card' | 'passport' | 'other',
        idNumber,
        faceVerified: body.face_verified !== false,
      },
      ip: getClientIp(req),
    });
    if (!kycRes.ok) return bad(kycRes.error, kycRes.status);
  }

  const userRow = db
    .prepare('SELECT kyc_status FROM users WHERE id = ?')
    .get(userId) as { kyc_status: string } | undefined;
  const ownerKycStatus = userRow?.kyc_status ?? 'unverified';

  const limitRes = checkOrgCreationLimits(db, {
    ownerUserId: userId,
    licenseNo: licenseNo ?? null,
    orgName,
  });
  if (!limitRes.ok) return bad(limitRes.error, limitRes.status);

  const review = runOrgAutoReview(db, {
    name: orgName,
    orgType,
    contactName,
    contactPhone,
    description: description ?? null,
    ownerKycStatus,
  });

  const orgId = uid('org');
  db.transaction(() => {
    db.prepare(
      `INSERT INTO organizations
       (id, name, org_type, city, contact_name, contact_phone, contact_email, license_no, license_hash, description,
        owner_user_id, status, auto_review_status, auto_review_note, reviewed_by, reviewed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      orgId,
      orgName,
      orgType,
      city ?? null,
      contactName,
      contactPhone,
      contactEmail ?? userEmail,
      licenseNo ?? null,
      limitRes.licenseHash,
      description ?? null,
      userId,
      review.initialStatus,
      review.autoReviewStatus,
      review.note,
      review.initialStatus === 'approved' ? '自动化审核' : null,
      review.initialStatus === 'approved' ? new Date().toISOString() : null,
    );

    if (nextRole === 'organizer') {
      db.prepare("UPDATE users SET role = 'organizer' WHERE id = ? AND role = 'volunteer'").run(userId);
    }

    logActivity(db, 'organization', `${userName} 申请组织入驻「${orgName}」`, userName);
    recordAuditLog(db, {
      actorId: userId,
      actorRole: nextRole,
      actorName: userName,
      action: 'organization.apply',
      targetType: 'organization',
      targetId: orgId,
      reason: review.note,
      ip: getClientIp(req),
    });
  }).immediate();

  const nextSession: Session = { uid: userId, name: userName, email: userEmail, role: nextRole };
  const res = NextResponse.json(
    {
      ok: true,
      organization_id: orgId,
      status: review.initialStatus,
      auto_review_status: review.autoReviewStatus,
      auto_review_note: review.note,
      kyc_status: ownerKycStatus,
      session: nextSession,
    },
    { status: 201 },
  );
  res.cookies.set(COOKIE_NAME, createToken(nextSession), sessionCookieOptions(req));
  return res;
}
