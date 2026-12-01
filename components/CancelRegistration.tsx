'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function CancelRegistration({ registrationId }: { registrationId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    if (busy) return;
    if (!confirm('确定取消这次报名？取消后如需参加需重新报名。')) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/portal/cancel-registration', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ registration_id: registrationId }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => null);
        throw new Error(d?.error || '取消失败，请稍后重试。');
      }
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : '取消失败，请稍后重试。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
      <button className="btn btn-sm" type="button" disabled={busy} onClick={cancel} aria-label="取消报名">
        {busy ? '取消中…' : '取消'}
      </button>
      {error ? <span className="form-error" role="alert">{error}</span> : null}
    </span>
  );
}
