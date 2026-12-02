import { getDb } from '@/lib/db';
import { requireAuth, ok, bad, readJson, cleanText, isOneOf } from '@/lib/api-helpers';
import { submitUserKyc } from '@/lib/kyc';
import { getClientIp } from '@/lib/audit';

const ID_TYPES = ['id_card', 'passport', 'other'] as const;

export async function POST(req: Request) {
  const session = await requireAuth();
  if (!session) return bad('请先登录', 401);
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');

  const realName = cleanText(body.real_name, 50);
  if (!realName) return bad('请填写真实姓名');
  const idType = 'id_type' in body ? body.id_type : 'id_card';
  if (!isOneOf(idType, ID_TYPES)) return bad('证件类型不支持');
  const idNumber = cleanText(body.id_number, 32);
  if (!idNumber) return bad('请填写证件号码');
  const faceVerified = body.face_verified !== false;

  const db = getDb();
  const res = submitUserKyc(db, {
    userId: session.uid,
    actorRole: session.role,
    input: {
      realName,
      idType,
      idNumber,
      faceVerified,
    },
    ip: getClientIp(req),
  });

  if (!res.ok) return bad(res.error, res.status);
  return ok({
    ok: true,
    kyc_status: res.kycStatus,
    face_verify_status: res.faceVerifyStatus,
    id_number_masked: res.maskedIdNumber,
    note: res.note,
  });
}
