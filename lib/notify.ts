import type Database from 'better-sqlite3';
import { uid } from './db';

export interface NotificationPayload {
  userId: string;
  eventId?: string | null;
  type: string;
  title: string;
  body: string;
}

export interface NotificationProvider {
  name: string;
  send(db: Database.Database, payload: NotificationPayload): void;
}

export class InAppNotificationProvider implements NotificationProvider {
  name = 'in_app';

  send(db: Database.Database, payload: NotificationPayload): void {
    db.prepare(
      `INSERT INTO notifications (id, user_id, event_id, type, title, body, channel)
       VALUES (?, ?, ?, ?, ?, ?, 'in_app')`,
    ).run(uid('ntf'), payload.userId, payload.eventId ?? null, payload.type, payload.title, payload.body);
  }
}

/**
 * Idempotently generate upcoming-event reminder notifications for a user's
 * approved registrations that start within their configured reminder window.
 */
export function syncUpcomingEventReminders(db: Database.Database, userId: string): number {
  const vol = db
    .prepare('SELECT id, reminder_hours_before FROM volunteers WHERE user_id = ?')
    .get(userId) as { id: string; reminder_hours_before: number } | undefined;
  if (!vol || vol.reminder_hours_before <= 0) return 0;

  const nowMs = Date.now();
  const windowEndMs = nowMs + vol.reminder_hours_before * 3600_000;

  const regs = db
    .prepare(
      `SELECT r.event_id, e.title, e.start_at, e.location, e.city
       FROM registrations r
       JOIN events e ON e.id = r.event_id
       WHERE r.volunteer_id = ? AND r.status = 'approved' AND e.status IN ('open', 'ongoing')`,
    )
    .all(vol.id) as Array<{ event_id: string; title: string; start_at: string; location: string | null; city: string | null }>;

  const provider = new InAppNotificationProvider();
  let created = 0;

  for (const r of regs) {
    const startMs = Date.parse(r.start_at);
    if (Number.isNaN(startMs) || startMs < nowMs || startMs > windowEndMs) continue;

    const exists = db
      .prepare("SELECT id FROM notifications WHERE user_id = ? AND event_id = ? AND type = 'upcoming_reminder'")
      .get(userId, r.event_id);
    if (exists) continue;

    const hoursLeft = Math.max(1, Math.round((startMs - nowMs) / 3600_000));
    const place = [r.city, r.location].filter(Boolean).join(' · ') || '待定';
    provider.send(db, {
      userId,
      eventId: r.event_id,
      type: 'upcoming_reminder',
      title: `行前提醒：「${r.title}」约 ${hoursLeft} 小时后开始`,
      body: `活动地点：${place}。可在「我的空间」点击一键导航前往现场并准时签到。`,
    });
    created++;
  }

  return created;
}
