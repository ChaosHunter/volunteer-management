import QRCode from 'qrcode';
import { getDb } from '@/lib/db';
import { requireAuth, ok, bad } from '@/lib/api-helpers';
import { canManageEvent } from '@/lib/event-utils';
import { createDynamicCheckinToken, createStaticCheckinToken } from '@/lib/qr';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const { id } = await params;

  const db = getDb();
  const event = db
    .prepare('SELECT id, title, owner_user_id, checkin_qr_secret FROM events WHERE id = ?')
    .get(id) as { id: string; title: string; owner_user_id: string | null; checkin_qr_secret: string | null } | undefined;
  if (!event) return bad('未找到该活动', 404);
  if (!canManageEvent(session, event)) return bad('无权访问该活动二维码', 403);
  if (!event.checkin_qr_secret) return bad('活动密钥尚未初始化', 500);

  const origin = new URL(req.url).origin;
  const signupUrl = `${origin}/portal/events/${event.id}?from=qr`;
  const staticToken = createStaticCheckinToken(event.id, event.checkin_qr_secret);
  const dynamicToken = createDynamicCheckinToken(event.id, event.checkin_qr_secret);

  const [signupQr, staticQr, dynamicQr] = await Promise.all([
    QRCode.toDataURL(signupUrl, { width: 260, margin: 1 }),
    QRCode.toDataURL(staticToken, { width: 260, margin: 1 }),
    QRCode.toDataURL(dynamicToken, { width: 260, margin: 1 }),
  ]);

  const nowMs = Date.now();
  const secondsLeft = 60 - (Math.floor(nowMs / 1000) % 60);

  return ok({
    signupUrl,
    signupQr,
    staticToken,
    staticQr,
    dynamicToken,
    dynamicQr,
    secondsLeft,
  });
}
