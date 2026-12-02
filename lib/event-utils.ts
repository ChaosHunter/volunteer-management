import type { PayoutMethod, Session, VEvent } from './types';

export function parsePayoutMethods(raw: unknown): PayoutMethod[] {
  let list: unknown[] = [];
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = [];
    }
  } else if (Array.isArray(raw)) {
    list = raw;
  }
  const allowed = list.filter((m): m is PayoutMethod => m === 'wechat' || m === 'alipay' || m === 'cash');
  return allowed.length > 0 ? Array.from(new Set(allowed)) : ['cash'];
}

export function shapeEventRow<T extends Record<string, unknown>>(row: T): Omit<T, 'checkin_qr_secret'> & {
  allowed_payout_methods: PayoutMethod[];
} {
  const copy = { ...row };
  delete (copy as Record<string, unknown>).checkin_qr_secret;
  return {
    ...copy,
    allowed_payout_methods: parsePayoutMethods(row.allowed_payout_methods),
  };
}

export function canManageEvent(session: Session, event: Pick<VEvent, 'owner_user_id'>): boolean {
  if (session.role === 'admin') return true;
  if (session.role !== 'organizer') return false;
  return event.owner_user_id === session.uid;
}

export function formatMoneyYuan(cents: number): string {
  return `¥${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
}

export function payoutMethodLabel(method: PayoutMethod | null | undefined): string {
  if (method === 'wechat') return '微信直接转账';
  if (method === 'alipay') return '支付宝直接转账';
  if (method === 'cash') return '现场现金';
  return '—';
}
