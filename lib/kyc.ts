import { createHash } from 'node:crypto';
import type Database from 'better-sqlite3';
import { logActivity } from './db';
import { recordAuditLog } from './audit';
import type { FaceVerifyStatus, KycStatus } from './types';

export interface KycSubmitInput {
  realName: string;
  idType: 'id_card' | 'passport' | 'other';
  idNumber: string;
  faceVerified: boolean;
}

export interface KycVerifyResult {
  ok: boolean;
  kycStatus: KycStatus;
  faceVerifyStatus: FaceVerifyStatus;
  maskedIdNumber: string;
  idHash: string;
  note: string;
}

export interface VerificationProvider {
  name: string;
  verify(input: KycSubmitInput): KycVerifyResult;
}

export function maskIdNumber(raw: string): string {
  const clean = raw.trim().toUpperCase();
  if (clean.length <= 6) return `${clean.slice(0, 1)}***${clean.slice(-1)}`;
  return `${clean.slice(0, 4)}${'*'.repeat(Math.max(4, clean.length - 8))}${clean.slice(-4)}`;
}

export function hashIdNumber(idType: string, raw: string): string {
  return createHash('sha256').update(`${idType}:${raw.trim().toUpperCase()}`).digest('hex');
}

/**
 * Simulated eKYC + Face Liveness provider.
 * Replace `verify` with real Aliyun/Tencent eKYC SDK integration in production.
 */
export class MockVerificationProvider implements VerificationProvider {
  name = 'mock_ekyc';

  verify(input: KycSubmitInput): KycVerifyResult {
    const cleanId = input.idNumber.trim().toUpperCase();
    const masked = maskIdNumber(cleanId);
    const idHash = hashIdNumber(input.idType, cleanId);

    if (input.idType === 'id_card' && !/^\d{17}[\dX]$/.test(cleanId)) {
      return {
        ok: false,
        kycStatus: 'rejected',
        faceVerifyStatus: 'unverified',
        maskedIdNumber: masked,
        idHash,
        note: '身份证号格式不正确（应为 18 位）',
      };
    }
    if (cleanId.length < 5 || cleanId.length > 32) {
      return {
        ok: false,
        kycStatus: 'rejected',
        faceVerifyStatus: 'unverified',
        maskedIdNumber: masked,
        idHash,
        note: '证件号长度不正确',
      };
    }
    if (!input.faceVerified) {
      return {
        ok: false,
        kycStatus: 'pending',
        faceVerifyStatus: 'unverified',
        maskedIdNumber: masked,
        idHash,
        note: '已提交证件信息，待完成人脸核验',
      };
    }
    return {
      ok: true,
      kycStatus: 'verified',
      faceVerifyStatus: 'passed',
      maskedIdNumber: masked,
      idHash,
      note: '实名与人脸核验流程通过（预留模拟核验）',
    };
  }
}

export function submitUserKyc(
  db: Database.Database,
  params: {
    userId: string;
    actorRole: string;
    input: KycSubmitInput;
    ip?: string | null;
  },
): { ok: true; kycStatus: KycStatus; faceVerifyStatus: FaceVerifyStatus; maskedIdNumber: string; note: string } | { ok: false; error: string; status: number } {
  const provider = new MockVerificationProvider();
  const res = provider.verify(params.input);
  if (!res.ok && res.kycStatus === 'rejected') {
    return { ok: false, error: res.note, status: 400 };
  }

  // Prevent duplicate ID binding across different user accounts
  const dup = db
    .prepare("SELECT id FROM users WHERE id_number_hash = ? AND id != ? AND kyc_status = 'verified'")
    .get(res.idHash, params.userId) as { id: string } | undefined;
  if (dup) {
    return { ok: false, error: '该证件号已绑定其他账号', status: 409 };
  }

  db.transaction(() => {
    db.prepare(
      `UPDATE users
       SET kyc_status = ?, real_name = ?, id_type = ?, id_number_masked = ?, id_number_hash = ?,
           face_verify_status = ?, face_verified_at = CASE WHEN ? = 'passed' THEN datetime('now') ELSE face_verified_at END,
           kyc_submitted_at = datetime('now'), kyc_note = ?
       WHERE id = ?`,
    ).run(
      res.kycStatus,
      params.input.realName.trim(),
      params.input.idType,
      res.maskedIdNumber,
      res.idHash,
      res.faceVerifyStatus,
      res.faceVerifyStatus,
      res.note,
      params.userId,
    );

    if (res.kycStatus === 'verified') {
      db.prepare("UPDATE volunteers SET status = CASE WHEN status = 'pending' THEN 'active' ELSE status END WHERE user_id = ?").run(
        params.userId,
      );
    }

    logActivity(db, 'kyc', `${params.input.realName.trim()} 完成实名与人脸核验（${res.kycStatus}）`, params.input.realName.trim());
    recordAuditLog(db, {
      actorId: params.userId,
      actorRole: params.actorRole,
      actorName: params.input.realName.trim(),
      action: 'user.kyc_submit',
      targetType: 'user',
      targetId: params.userId,
      reason: res.note,
      ip: params.ip ?? null,
      payload: { idType: params.input.idType, kycStatus: res.kycStatus, faceVerifyStatus: res.faceVerifyStatus },
    });
  }).immediate();

  return {
    ok: true,
    kycStatus: res.kycStatus,
    faceVerifyStatus: res.faceVerifyStatus,
    maskedIdNumber: res.maskedIdNumber,
    note: res.note,
  };
}
