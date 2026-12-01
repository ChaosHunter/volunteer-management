'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function CancelRegistration({ registrationId }: { registrationId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button className="btn btn-sm" disabled={busy} onClick={async () => {
      setBusy(true);
      try {
        await fetch('/api/portal/cancel-registration', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ registration_id: registrationId }) });
        router.refresh();
      } finally { setBusy(false); }
    }}>取消</button>
  );
}
