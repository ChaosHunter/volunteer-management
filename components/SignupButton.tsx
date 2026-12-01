'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { RegStatus } from '@/lib/types';

const REG_LABEL: Record<RegStatus, string> = { pending: '待审核', approved: '已通过', rejected: '已拒绝', cancelled: '已取消' };

export function SignupButton({
  eventId,
  authed,
  existingStatus,
  registrationId,
  full,
}: {
  eventId: string;
  authed: boolean;
  existingStatus?: RegStatus | null;
  registrationId?: string | null;
  full?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  if (!authed) {
    return (
      <a href={`/portal/register?event=${eventId}`} className="btn primary">登录 / 注册后报名</a>
    );
  }

  if (existingStatus && existingStatus !== 'rejected' && existingStatus !== 'cancelled') {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span className={`pill ${existingStatus === 'approved' ? 'pos' : 'warn'}`}>我已报名 · {REG_LABEL[existingStatus]}</span>
        {!registrationId ? null : (
          <button className="btn btn-sm" disabled={busy} onClick={async () => {
            setBusy(true); setMsg(null);
            try {
              const res = await fetch('/api/portal/cancel-registration', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ registration_id: registrationId }) });
              const d = await res.json();
              if (!res.ok) throw new Error(d.error || '取消失败');
              router.refresh();
            } catch (e) { setMsg(e instanceof Error ? e.message : '取消失败'); }
            finally { setBusy(false); }
          }}>取消报名</button>
        )}
        {msg ? <span style={{ color: 'var(--negative)', fontSize: 12 }}>{msg}</span> : null}
      </div>
    );
  }

  if (full) return <button className="btn" disabled>名额已满</button>;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <button className="btn primary" disabled={busy} onClick={async () => {
        setBusy(true); setMsg(null);
        try {
          const res = await fetch('/api/portal/signup-event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event_id: eventId }) });
          const d = await res.json();
          if (!res.ok) throw new Error(d.error || '报名失败');
          router.refresh();
        } catch (e) { setMsg(e instanceof Error ? e.message : '报名失败'); }
        finally { setBusy(false); }
      }}>{busy ? '报名中…' : '我要报名'}</button>
      {msg ? <span style={{ color: 'var(--negative)', fontSize: 12 }}>{msg}</span> : null}
    </div>
  );
}
