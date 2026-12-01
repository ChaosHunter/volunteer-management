'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { EventStatus, RegStatus } from '@/lib/types';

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
}: {
  eventId: string;
  authed: boolean;
  existingStatus?: RegStatus | null;
  registrationId?: string | null;
  full?: boolean;
  canCancel?: boolean;
  eventStatus?: EventStatus;
  selfSignupOpen?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const loginHref = `/login?next=${encodeURIComponent(`/portal/events/${eventId}`)}`;

  if (existingStatus) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span className={`pill ${existingStatus === 'approved' ? 'pos' : existingStatus === 'rejected' ? 'neg' : 'warn'}`}>
          {existingStatus === 'rejected' ? '报名未通过' : existingStatus === 'cancelled' ? '报名已取消' : `我已报名 · ${REG_LABEL[existingStatus]}`}
        </span>
        {existingStatus === 'rejected' ? (
          <span className="count-note">报名未通过，如需重新报名请联系组织者。</span>
        ) : null}
        {registrationId && canCancel && (existingStatus === 'pending' || existingStatus === 'approved') ? (
          <button className="btn btn-sm" type="button" disabled={busy} onClick={async () => {
            if (!confirm('确定取消这次报名？取消后如需参加需重新报名。')) return;
            setBusy(true); setMsg(null);
            try {
              const res = await fetch('/api/portal/cancel-registration', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ registration_id: registrationId }) });
              const d = await res.json().catch(() => ({}));
              if (!res.ok) throw new Error(d.error || '取消失败');
              router.refresh();
            } catch (e) { setMsg(e instanceof Error ? e.message : '取消失败'); }
            finally { setBusy(false); }
          }}>取消报名</button>
        ) : null}
        {msg ? <span className="form-error" role="alert">{msg}</span> : null}
      </div>
    );
  }

  if (eventStatus && eventStatus !== 'open' && eventStatus !== 'ongoing') {
    return (
      <div className="count-note">
        {eventStatus === 'cancelled' ? '活动已取消，报名已关闭。' : eventStatus === 'finished' ? '活动已结束。' : '活动暂未开放报名。'}
      </div>
    );
  }

  if (!selfSignupOpen) {
    return <div className="count-note">当前未开放自助报名，请联系组织者报名。</div>;
  }

  if (full) return <button className="btn" type="button" disabled>名额已满</button>;

  if (!authed) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <Link href={loginHref} className="btn">登录后报名</Link>
        <Link href={`/portal/register?event=${eventId}`} className="btn primary">注册并报名</Link>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      <button className="btn primary" type="button" disabled={busy} onClick={async () => {
        setBusy(true); setMsg(null);
        try {
          const res = await fetch('/api/portal/signup-event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event_id: eventId }) });
          const d = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(d.error || '报名失败');
          router.refresh();
        } catch (e) { setMsg(e instanceof Error ? e.message : '报名失败'); }
        finally { setBusy(false); }
      }}>{busy ? '报名中…' : '我要报名'}</button>
      {msg ? <span className="form-error" role="alert">{msg}</span> : null}
    </div>
  );
}
