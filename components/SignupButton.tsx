'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { payoutMethodLabel } from '@/lib/event-utils';
import type { AllowanceType, EventStatus, KycStatus, PayoutMethod, RegStatus } from '@/lib/types';

const REG_LABEL: Record<RegStatus, string> = { pending: '待审核', approved: '已通过', rejected: '已拒绝', cancelled: '已取消' };

export function SignupButton({
  eventId,
  authed,
  existingStatus,
  registrationId,
  full,
  canCancel = true,
  eventStatus,
  selfSignupOpen = true,
  allowedPayoutMethods = ['cash'],
  allowanceType = 'none',
  allowanceAmount = 0,
  boundChannels = [],
  kycRequired = false,
  userKycStatus = 'unverified',
}: {
  eventId: string;
  authed: boolean;
  existingStatus?: RegStatus | null;
  registrationId?: string | null;
  full?: boolean;
  canCancel?: boolean;
  eventStatus?: EventStatus;
  selfSignupOpen?: boolean;
  allowedPayoutMethods?: PayoutMethod[];
  allowanceType?: AllowanceType;
  allowanceAmount?: number;
  boundChannels?: Array<'wechat' | 'alipay'>;
  kycRequired?: boolean;
  userKycStatus?: KycStatus;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [payoutMethod, setPayoutMethod] = useState<PayoutMethod>(allowedPayoutMethods[0] ?? 'cash');
  const loginHref = `/login?next=${encodeURIComponent(`/portal/events/${eventId}`)}`;

  if (existingStatus && existingStatus !== 'cancelled' && existingStatus !== 'rejected') {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span className={`pill ${existingStatus === 'approved' ? 'pos' : 'warn'}`}>
          我已报名 · {REG_LABEL[existingStatus]}
        </span>
        {existingStatus === 'approved' ? (
          <Link href="/portal/my" className="btn btn-sm primary">
            去签到 / 导航 / 查看提醒
          </Link>
        ) : null}
        {registrationId && canCancel ? (
          <button
            className="btn btn-sm"
            type="button"
            disabled={busy}
            onClick={async () => {
              if (!confirm('确定取消这次报名？取消后如需参加需重新报名。')) return;
              setBusy(true);
              setMsg(null);
              try {
                const res = await fetch('/api/portal/cancel-registration', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ registration_id: registrationId }),
                });
                const d = await res.json().catch(() => ({}));
                if (!res.ok) throw new Error(d.error || '取消失败');
                router.refresh();
              } catch (e) {
                setMsg(e instanceof Error ? e.message : '取消失败');
              } finally {
                setBusy(false);
              }
            }}
          >
            取消报名
          </button>
        ) : null}
        {msg ? (
          <span className="form-error" role="alert">
            {msg}
          </span>
        ) : null}
      </div>
    );
  }

  if (eventStatus && eventStatus !== 'open' && eventStatus !== 'ongoing') {
    return (
      <div className="count-note">
        {eventStatus === 'cancelled'
          ? '活动已取消，报名已关闭。'
          : eventStatus === 'finished'
            ? '活动已结束。'
            : '活动暂未开放报名。'}
      </div>
    );
  }

  if (!selfSignupOpen) {
    return <div className="count-note">当前未开放自助报名，请联系组织者报名。</div>;
  }

  if (full) {
    return (
      <button className="btn" type="button" disabled>
        名额已满
      </button>
    );
  }

  if (!authed) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <Link href={loginHref} className="btn">
          登录后报名
        </Link>
        <Link href={`/portal/register?event=${eventId}`} className="btn primary">
          注册并报名
        </Link>
      </div>
    );
  }

  const needsKyc = kycRequired && userKycStatus !== 'verified';
  const hasAllowance = allowanceType !== 'none' && allowanceAmount > 0;
  const needsBind = hasAllowance && payoutMethod !== 'cash' && !boundChannels.includes(payoutMethod);

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {needsKyc ? (
        <div className="count-note" style={{ color: 'var(--warning)' }}>
          本场活动（或全站策略）要求参与者完成实名与人脸认证，请先
          <Link href="/portal/my#kyc" style={{ color: 'var(--accent)', textDecoration: 'underline', margin: '0 4px' }}>
            前往「我的空间」完成实名认证
          </Link>
          后再报名。
        </div>
      ) : null}

      {hasAllowance ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <span style={{ fontSize: 13, fontWeight: 500 }}>希望组织者如何发放活动补贴：</span>
          {allowedPayoutMethods.map((m) => (
            <label key={m} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 13, cursor: 'pointer' }}>
              <input
                type="radio"
                name="payout_method"
                value={m}
                checked={payoutMethod === m}
                onChange={() => {
                  setPayoutMethod(m);
                  setMsg(null);
                }}
              />
              <span>{payoutMethodLabel(m)}</span>
            </label>
          ))}
        </div>
      ) : null}

      {needsBind ? (
        <div className="count-note" style={{ color: 'var(--warning)' }}>
          你尚未登记个人{payoutMethod === 'wechat' ? '微信' : '支付宝'}收款码或账号，请先
          <Link href="/portal/my#payout" style={{ color: 'var(--accent)', textDecoration: 'underline', margin: '0 4px' }}>
            前往「我的空间」上传个人收款码
          </Link>
          ，以便组织者直接扫码转账给你。
        </div>
      ) : null}

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <button
          className="btn primary"
          type="button"
          disabled={busy || needsBind || needsKyc}
          onClick={async () => {
            setBusy(true);
            setMsg(null);
            try {
              const res = await fetch('/api/portal/signup-event', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ event_id: eventId, payout_method: payoutMethod }),
              });
              const d = await res.json().catch(() => ({}));
              if (!res.ok) throw new Error(d.error || '报名失败');
              router.refresh();
            } catch (e) {
              setMsg(e instanceof Error ? e.message : '报名失败');
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? '报名中…' : existingStatus === 'rejected' || existingStatus === 'cancelled' ? '重新报名' : '我要报名'}
        </button>
        {msg ? (
          <span className="form-error" role="alert">
            {msg}
          </span>
        ) : null}
      </div>
    </div>
  );
}
