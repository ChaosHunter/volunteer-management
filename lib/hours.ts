import type Database from 'better-sqlite3';
import { uid } from './db';

export interface CheckoutHoursInput {
  registrationId: string;
  volunteerId: string;
  eventId: string;
  title: string;
  hours: number;
  date: string;
}

function findLinkedRecord(
  db: Database.Database,
  input: Pick<CheckoutHoursInput, 'registrationId' | 'volunteerId' | 'eventId' | 'date'>,
): { id: string } | undefined {
  const linked = db.prepare('SELECT id FROM hours_records WHERE registration_id = ?').get(input.registrationId) as
    | { id: string }
    | undefined;
  if (linked) return linked;
  // Records written before registration_id existed: adopt a single matching auto record.
  return db
    .prepare(
      `SELECT id FROM hours_records
       WHERE registration_id IS NULL AND volunteer_id = ? AND event_id = ? AND date = ? AND type = '活动'
       ORDER BY created_at ASC LIMIT 1`,
    )
    .get(input.volunteerId, input.eventId, input.date) as { id: string } | undefined;
}

/** Insert or update the single hours record owned by a registration. */
export function upsertCheckoutHours(db: Database.Database, input: CheckoutHoursInput): void {
  const existing = findLinkedRecord(db, input);
  if (existing) {
    db.prepare('UPDATE hours_records SET hours = ?, registration_id = ? WHERE id = ?').run(
      input.hours,
      input.registrationId,
      existing.id,
    );
    return;
  }
  db.prepare(
    `INSERT INTO hours_records (id, volunteer_id, event_id, title, hours, date, type, note, registration_id)
     VALUES (?, ?, ?, ?, ?, ?, '活动', NULL, ?)`,
  ).run(uid('h'), input.volunteerId, input.eventId, input.title, input.hours, input.date, input.registrationId);
}

/** Keep a manually edited registration total in sync with its linked hours record. */
export function syncRegistrationHours(db: Database.Database, registrationId: string, hours: number): void {
  const reg = db
    .prepare('SELECT volunteer_id, event_id, checked_in_at FROM registrations WHERE id = ?')
    .get(registrationId) as { volunteer_id: string; event_id: string; checked_in_at: string | null } | undefined;
  if (!reg?.checked_in_at) return;
  const date = new Date(reg.checked_in_at).toISOString().slice(0, 10);
  const existing = findLinkedRecord(db, {
    registrationId,
    volunteerId: reg.volunteer_id,
    eventId: reg.event_id,
    date,
  });
  if (!existing) return;
  db.prepare('UPDATE hours_records SET hours = ?, registration_id = ? WHERE id = ?').run(
    hours,
    registrationId,
    existing.id,
  );
}
