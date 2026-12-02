import { getDb, uid, logActivity } from '@/lib/db';
import { requireAuth, ok, bad, readJson, cleanText, optionalText } from '@/lib/api-helpers';
import { ensureOwnVolunteer, getOwnVolunteer } from '@/lib/volunteer';

export async function GET() {
  const session = await requireAuth();
  if (!session) return bad('请先登录', 401);
  const db = getDb();
  const vol = ensureOwnVolunteer(db, { id: session.uid, name: session.name, email: session.email });
  const accounts = db
    .prepare('SELECT * FROM volunteer_payout_accounts WHERE volunteer_id = ? ORDER BY updated_at DESC')
    .all(vol.id);

  return ok({ accounts });
}

export async function POST(req: Request) {
  const session = await requireAuth();
  if (!session) return bad('请先登录', 401);
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');

  const channel = body.channel;
  if (channel !== 'wechat' && channel !== 'alipay') {
    return bad('收款渠道仅支持 wechat 或 alipay');
  }
  const accountName = cleanText(body.account_name, 80);
  const accountNo = optionalText(body.account_no, 120);
  const qrImageUrl = 'qr_image_url' in body ? optionalText(body.qr_image_url, 250_000) : null;
  if (!accountName) return bad('请填写收款人实名/昵称');
  if (accountNo === undefined) return bad('账号格式不正确');
  if (qrImageUrl === undefined) return bad('收款码图片过大（建议控制在 150KB 以内）');
  if (!accountNo && !qrImageUrl) {
    return bad('请填写收款账号或上传个人收款二维码图片');
  }

  const db = getDb();
  const vol = ensureOwnVolunteer(db, { id: session.uid, name: session.name, email: session.email });

  const existing = db
    .prepare('SELECT id FROM volunteer_payout_accounts WHERE volunteer_id = ? AND channel = ?')
    .get(vol.id, channel) as { id: string } | undefined;

  let accountId: string;
  if (existing) {
    accountId = existing.id;
    db.prepare(
      `UPDATE volunteer_payout_accounts
       SET account_no = ?, account_name = ?, qr_image_url = ?, updated_at = datetime('now')
       WHERE id = ?`,
    ).run(accountNo ?? '', accountName, qrImageUrl ?? null, existing.id);
  } else {
    accountId = uid('pa');
    db.prepare(
      `INSERT INTO volunteer_payout_accounts (id, volunteer_id, channel, account_no, account_name, qr_image_url)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(accountId, vol.id, channel, accountNo ?? '', accountName, qrImageUrl ?? null);
  }

  logActivity(db, 'payout', `${vol.name} 更新个人${channel === 'wechat' ? '微信' : '支付宝'}收款信息`, vol.name);
  return ok({ ok: true, id: accountId }, { status: 201 });
}

export async function DELETE(req: Request) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  const url = new URL(req.url);
  const id = (url.searchParams.get('id') || '').trim();
  if (!id) return bad('缺少账号 ID');

  const db = getDb();
  const own = getOwnVolunteer(db, session.uid);
  if (!own) return bad('未找到档案', 404);
  const res = db.prepare('DELETE FROM volunteer_payout_accounts WHERE id = ? AND volunteer_id = ?').run(id, own.id);
  if (res.changes === 0) return bad('未找到该收款信息', 404);
  return ok({ ok: true });
}
