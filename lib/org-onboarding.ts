import { createHash } from 'node:crypto';
import type Database from 'better-sqlite3';
import { getBoolSetting, getIntSetting } from './settings';
import type { OrgStatus, OrgType } from './types';

export function computeOrgProfileHash(licenseNo: string | null | undefined, orgName: string): string {
  const key = licenseNo && licenseNo.trim() ? `lic:${licenseNo.trim().toUpperCase()}` : `name:${orgName.trim().toLowerCase()}`;
  return createHash('sha256').update(key).digest('hex');
}

export function checkOrgCreationLimits(
  db: Database.Database,
  params: { ownerUserId: string; licenseNo?: string | null; orgName: string },
): { ok: true; licenseHash: string } | { ok: false; error: string; status: number } {
  const maxPerUser = getIntSetting(db, 'max_orgs_per_user', 2, 1, 10);
  const maxPerProfile = getIntSetting(db, 'max_orgs_per_profile', 2, 1, 10);
  const licenseHash = computeOrgProfileHash(params.licenseNo, params.orgName);

  const userCount = (
    db
      .prepare("SELECT COUNT(*) AS c FROM organizations WHERE owner_user_id = ? AND status != 'rejected'")
      .get(params.ownerUserId) as { c: number }
  ).c;
  if (userCount >= maxPerUser) {
    return {
      ok: false,
      error: `每个实名认证用户最多只能创建 ${maxPerUser} 个组织（当前已有 ${userCount} 个）`,
      status: 409,
    };
  }

  const profileCount = (
    db
      .prepare("SELECT COUNT(*) AS c FROM organizations WHERE license_hash = ? AND status != 'rejected'")
      .get(licenseHash) as { c: number }
  ).c;
  if (profileCount >= maxPerProfile) {
    return {
      ok: false,
      error: `该套组织资质/名称资料最多只能创建 ${maxPerProfile} 个组织，已达上限`,
      status: 409,
    };
  }

  return { ok: true, licenseHash };
}

const BANNED_KEYWORDS = ['传销', '赌博', '诈骗', '刷单', '色情', '非法集资'];

export interface AutoReviewResult {
  autoReviewStatus: 'passed' | 'manual_needed' | 'failed';
  initialStatus: OrgStatus;
  note: string;
}

/**
 * Pluggable automatic onboarding review pipeline.
 * Evaluates basic compliance, contact format, sensitive words, and owner KYC status.
 */
export function runOrgAutoReview(
  db: Database.Database,
  params: {
    name: string;
    orgType: OrgType;
    contactName: string;
    contactPhone: string;
    description?: string | null;
    ownerKycStatus: string;
  },
): AutoReviewResult {
  const combined = `${params.name} ${params.description ?? ''}`;
  for (const kw of BANNED_KEYWORDS) {
    if (combined.includes(kw)) {
      return {
        autoReviewStatus: 'failed',
        initialStatus: 'rejected',
        note: `自动化初审命中风控敏感词「${kw}」，系统自动驳回`,
      };
    }
  }

  if (!/^[\d+\-\s()]{6,20}$/.test(params.contactPhone.trim())) {
    return {
      autoReviewStatus: 'manual_needed',
      initialStatus: 'pending',
      note: '联系方式格式需人工复核',
    };
  }

  if (params.ownerKycStatus !== 'verified') {
    return {
      autoReviewStatus: 'manual_needed',
      initialStatus: 'pending',
      note: '申请人尚未完成实名与人脸核验，转人工或等待实名后复审',
    };
  }

  const autoApprove = getBoolSetting(db, 'org_auto_approve', false);
  if (autoApprove) {
    return {
      autoReviewStatus: 'passed',
      initialStatus: 'approved',
      note: '自动化审核通过：主体资料完整且实名认证已核验',
    };
  }

  return {
    autoReviewStatus: 'passed',
    initialStatus: 'pending',
    note: '自动化初审通过（实名与格式校验合格），等待管理员最终确认上线',
  };
}

export function checkEventCapacityLimits(
  db: Database.Database,
  params: {
    organizationId: string | null;
    capacity: number;
    excludeEventId?: string;
    isPublishing: boolean;
  },
): { ok: true } | { ok: false; error: string; status: number } {
  const maxEventCap = getIntSetting(db, 'max_event_capacity', 1000, 0, 100000);
  if (maxEventCap > 0) {
    if (params.capacity === 0) {
      return {
        ok: false,
        error: `全站已设置单场活动参与者上限（${maxEventCap} 人），请填写具体名额（不可设为不限）`,
        status: 400,
      };
    }
    if (params.capacity > maxEventCap) {
      return {
        ok: false,
        error: `单场活动名额（${params.capacity}）超出全站上限（${maxEventCap} 人）`,
        status: 400,
      };
    }
  }

  if (params.isPublishing && params.organizationId) {
    const maxOrgCap = getIntSetting(db, 'max_org_total_capacity', 5000, 0, 500000);
    if (maxOrgCap > 0) {
      const row = db
        .prepare(
          `SELECT COALESCE(SUM(capacity), 0) AS total
           FROM events
           WHERE organization_id = ?
             AND status NOT IN ('finished', 'cancelled', 'rejected', 'draft')
             ${params.excludeEventId ? 'AND id != ?' : ''}`,
        )
        .get(...(params.excludeEventId ? [params.organizationId, params.excludeEventId] : [params.organizationId])) as {
        total: number;
      };
      if (row.total + params.capacity > maxOrgCap) {
        return {
          ok: false,
          error: `该组织在办活动累计名额将达 ${row.total + params.capacity} 人，超出全站单组织上限（${maxOrgCap} 人）`,
          status: 409,
        };
      }
    }
  }

  return { ok: true };
}
