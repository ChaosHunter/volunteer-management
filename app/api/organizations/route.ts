import { NextResponse } from 'next/server';
import { getDb, uid, logActivity } from '@/lib/db';
import { requireAuth, ok, bad, readJson, cleanText, optionalText, isOneOf } from '@/lib/api-helpers';
import { checkOrgCreationLimits, runOrgAutoReview } from '@/lib/org-onboarding';
import { createToken, COOKIE_NAME, sessionCookieOptions } from '@/lib/auth';
import { recordAuditLog, getClientIp } from '@/lib/audit';
import type { OrgType, Session } from '@/lib/types';

const ORG_TYPES: readonly OrgType[] = ['enterprise', 'club', 'personal', 'other'];

export async function GET() {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  const db = getDb();

  const whereSql = session.role === 'admin' ? '' : 'WHERE o.owner_user_id = ?';
  const params = session.role === 'admin' ? [] : [session.uid];

  const rows = db
    .prepare(
      `SELECT o.*,
              u.name AS owner_name,
              u.kyc_status AS owner_kyc_status,
              (SELECT COUNT(*) FROM events e WHERE e.organization_id = o.id AND e.status NOT IN ('finished','cancelled','rejected','draft')) AS active_events_count,
              (SELECT COALESCE(SUM(e.capacity), 0) FROM events e WHERE e.organization_id = o.id AND e.status NOT IN ('finished','cancelled','rejected','draft')) AS active_capacity_sum
       FROM organizations o
       JOIN users u ON u.id = o.owner_user_id
       ${whereSql}
       ORDER BY CASE WHEN o.status = 'pending' THEN 0 ELSE 1 END ASC, datetime(o.created_at) DESC`,
    )
    .all(...params);

  return ok({ organizations: rows });
}

export async function POST(req: Request) {
  const session = await requireAuth();
  if (!session) return bad('请先登录', 401);
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');

  const name = cleanText(body.name, 100);
  if (!name) return bad('组织名称不能为空或过长');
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

  const db = getDb();
  const userRow = db
    .prepare('SELECT id, name, email, role, kyc_status FROM users WHERE id = ?')
    .get(session.uid) as { id: string; name: string; email: string; role: string; kyc_status: string } | undefined;
  if (!userRow) return bad('用户不存在', 404);

  const limitRes = checkOrgCreationLimits(db, {
    ownerUserId: session.uid,
    licenseNo: licenseNo ?? null,
    orgName: name,
  });
  if (!limitRes.ok) return bad(limitRes.error, limitRes.status);

  const review = runOrgAutoReview(db, {
    name,
    orgType,
    contactName,
    contactPhone,
    description: description ?? null,
    ownerKycStatus: userRow.kyc_status,
  });

  const orgId = uid('org');
  let upgradedSession: Session | null = null;

  db.transaction(() => {
    db.prepare(
      `INSERT INTO organizations
       (id, name, org_type, city, contact_name, contact_phone, contact_email, license_no, license_hash, description,
        owner_user_id, status, auto_review_status, auto_review_note, reviewed_by, reviewed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      orgId,
      name,
      orgType,
      city ?? null,
      contactName,
      contactPhone,
      contactEmail ?? userRow.email,
      licenseNo ?? null,
      limitRes.licenseHash,
      description ?? null,
      session.uid,
      review.initialStatus,
      review.autoReviewStatus,
      review.note,
      review.initialStatus === 'approved' ? '自动化审核' : null,
      review.initialStatus === 'approved' ? new Date().toISOString() : null,
    );

    if (userRow.role === 'volunteer') {
      db.prepare("UPDATE users SET role = 'organizer' WHERE id = ?").run(session.uid);
      upgradedSession = { uid: userRow.id, name: userRow.name, email: userRow.email, role: 'organizer' };
    }

    logActivity(
      db,
      'organization',
      `${userRow.name} 提交组织入驻「${name}」（${review.initialStatus === 'approved' ? '自动通过' : review.initialStatus === 'rejected' ? '自动驳回' : '待审核'}）`,
      userRow.name,
    );
    recordAuditLog(db, {
      actorId: session.uid,
      actorRole: upgradedSession ? 'organizer' : session.role,
      actorName: session.name,
      action: 'organization.create',
      targetType: 'organization',
      targetId: orgId,
      reason: review.note,
      ip: getClientIp(req),
      payload: { name, orgType, status: review.initialStatus, autoReviewStatus: review.autoReviewStatus },
    });
  }).immediate();

  const res = NextResponse.json(
    {
      id: orgId,
      status: review.initialStatus,
      auto_review_status: review.autoReviewStatus,
      auto_review_note: review.note,
      session: upgradedSession ?? session,
    },
    { status: 201 },
  );
  if (upgradedSession) {
    res.cookies.set(COOKIE_NAME, createToken(upgradedSession), sessionCookieOptions(req));
  }
  return res;
}
