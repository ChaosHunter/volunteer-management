import { getDb } from '@/lib/db';
import { getSetting } from '@/lib/settings';
import { shapeEventRow } from '@/lib/event-utils';
import { PortalEventsClient } from '@/components/PortalEventsClient';
import type { VEvent } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function PortalEvents() {
  const db = getDb();
  const selfSignupOpen = getSetting(db, 'allow_self_register', 'true') !== 'false';

  const rawEvents = db
    .prepare(
      `SELECT e.*, (SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id AND r.status IN ('approved','pending')) AS occupied_count,
              (SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id AND r.status='approved') AS approved_count
       FROM events e WHERE e.status IN ('open','ongoing') ORDER BY datetime(e.created_at) DESC, e.rowid DESC`,
    )
    .all() as Array<Record<string, unknown>>;

  const events = rawEvents.map((r) => shapeEventRow(r)) as unknown as VEvent[];
  const categories = (
    db.prepare("SELECT DISTINCT category FROM events WHERE status IN ('open','ongoing') ORDER BY category").all() as {
      category: string;
    }[]
  ).map((c) => c.category);

  return <PortalEventsClient initialEvents={events} categories={categories} selfSignupOpen={selfSignupOpen} />;
}
