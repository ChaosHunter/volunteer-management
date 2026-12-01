'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function CancelRegistration({ registrationId }: { registrationId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      <button className="btn btn-sm" disabled={busy} onClick={async () => {
        if (!confirm('确定取消这次报名？取消后如需参加需重新报名。')) return;
        setBusy(true);
        setError(null);
        try {
          const res = await fetch('/api/portal/cancel-registration', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ registration_id: registrationId }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || '取消失败');
          router.refresh();
        } catch (e) {
          setError(e instanceof Error ? e.message : '取消失败');
        } finally {
          setBusy(false);
        }
      }}>取消</button>
      {error ? <span style={{ color: 'var(--negative)', fontSize: 12 }}>{error}</span> : null}
    </span>
  );
}
