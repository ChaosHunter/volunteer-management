import type Database from 'better-sqlite3';
import { uid } from './db';

export interface OwnVolunteer {
  id: string;
  name: string;
  status: string;
  user_id: string | null;
}

export function getOwnVolunteer(db: Database.Database, userId: string): OwnVolunteer | undefined {
  return db.prepare('SELECT id, name, status, user_id FROM volunteers WHERE user_id = ?').get(userId) as OwnVolunteer | undefined;
}

/** Find the volunteer linked to a user; if none, create one (status pending). */
export function ensureOwnVolunteer(
  db: Database.Database,
  user: { id: string; name: string; email: string | null },
): OwnVolunteer {
  const existing = getOwnVolunteer(db, user.id);
  if (existing) return existing;
  const id = uid('v');
  db.prepare(
    `INSERT INTO volunteers (id, name, email, status, user_id, joined_at) VALUES (?, ?, ?, 'pending', ?, date('now'))`,
  ).run(id, user.name, user.email, user.id);
  return { id, name: user.name, status: 'pending', user_id: user.id };
}
