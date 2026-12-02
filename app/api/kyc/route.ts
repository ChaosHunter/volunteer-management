import { getDb } from '@/lib/db';
import { requireAuth, ok, bad } from '@/lib/api-helpers';

export async function GET() {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  const db = getDb();
  const user = db
    .prepare(
      `SELECT id, name, email, role, kyc_status, real_name, id_type, id_number_masked,
              face_verify_status, face_verified_at, kyc_submitted_at, kyc_note
       FROM users WHERE id = ?`,
    )
    .get(session.uid);
  if (!user) return bad('用户不存在', 404);
  return ok({ kyc: user });
}
