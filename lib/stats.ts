import type Database from 'better-sqlite3';
import type { ActivityItem, Stats, VEvent } from './types';

export function getStats(db: Database.Database): Stats {
  const one = (sql: string, params: unknown[] = []) => (db.prepare(sql).get(...params) as Record<string, number>).c ?? 0;
  const sum = (sql: string, params: unknown[] = []) => {
    const r = db.prepare(sql).get(...params) as { s: number | null };
    return r.s ?? 0;
  };

  return {
    volunteers_total: one('SELECT COUNT(*) AS c FROM volunteers'),
    volunteers_active: one("SELECT COUNT(*) AS c FROM volunteers WHERE status = 'active'"),
    volunteers_new_this_month: one("SELECT COUNT(*) AS c FROM volunteers WHERE joined_at >= date('now','start of month')"),
    events_total: one('SELECT COUNT(*) AS c FROM events'),
    events_open: one("SELECT COUNT(*) AS c FROM events WHERE status IN ('open','ongoing')"),
    events_upcoming: one("SELECT COUNT(*) AS c FROM events WHERE start_at > datetime('now') AND status IN ('open','ongoing')"),
    events_pending_review: one("SELECT COUNT(*) AS c FROM events WHERE status = 'pending_review'"),
    orgs_pending_review: one("SELECT COUNT(*) AS c FROM organizations WHERE status = 'pending'"),
    hours_total: sum('SELECT SUM(hours) AS s FROM hours_records'),
    hours_this_month: sum("SELECT SUM(hours) AS s FROM hours_records WHERE date >= date('now','start of month')"),
    registrations_total: one('SELECT COUNT(*) AS c FROM registrations'),
    registrations_pending: one("SELECT COUNT(*) AS c FROM registrations WHERE status = 'pending'"),
    checkins_total: one('SELECT COUNT(*) AS c FROM registrations WHERE checked_in_at IS NOT NULL'),
    active_volunteers_this_month: one(
      "SELECT COUNT(DISTINCT volunteer_id) AS c FROM hours_records WHERE date >= date('now','start of month')",
    ),
  };
}

export interface TrendPoint {
  month: string;
  label: string;
  hours: number;
}

export function getHoursTrend(db: Database.Database, months = 12): TrendPoint[] {
  const rows = db
    .prepare(
      `SELECT strftime('%Y-%m', date) AS month, SUM(hours) AS hours
       FROM hours_records
       WHERE date >= date('now','start of month', ?)
       GROUP BY month ORDER BY month`,
    )
    .all(`-${Math.max(0, months - 1)} months`) as { month: string; hours: number }[];

  const map = new Map(rows.map((r) => [r.month, r.hours]));
  const out: TrendPoint[] = [];
  const now = new Date();
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    out.push({ month: key, label: `${d.getMonth() + 1}月`, hours: Math.round((map.get(key) ?? 0) * 10) / 10 });
  }
  return out;
}

export interface NamedCount {
  name: string;
  value: number;
}

export function getEventsByCategory(db: Database.Database): NamedCount[] {
  return db
    .prepare('SELECT category AS name, COUNT(*) AS value FROM events GROUP BY category ORDER BY value DESC, name')
    .all() as NamedCount[];
}

export function getVolunteerStatusDist(db: Database.Database): NamedCount[] {
  const labels: Record<string, string> = { active: '已认证/活跃', pending: '待审核', inactive: '停用', blacklisted: '黑名单' };
  const rows = db.prepare('SELECT status AS name, COUNT(*) AS value FROM volunteers GROUP BY status').all() as NamedCount[];
  return rows.map((r) => ({ name: labels[r.name] ?? r.name, value: r.value })).sort((a, b) => b.value - a.value);
}

export interface TopVolunteer {
  id: string;
  name: string;
  city: string | null;
  hours: number;
  events_count: number;
}

export function getTopVolunteers(db: Database.Database, limit = 6): TopVolunteer[] {
  return db
    .prepare(
      `SELECT v.id, v.name, v.city,
              COALESCE(SUM(h.hours),0) AS hours,
              COUNT(DISTINCT h.event_id) AS events_count
       FROM volunteers v LEFT JOIN hours_records h ON h.volunteer_id = v.id
       GROUP BY v.id ORDER BY hours DESC, v.name LIMIT ?`,
    )
    .all(limit) as TopVolunteer[];
}

export function getRecentActivity(db: Database.Database, limit = 8): ActivityItem[] {
  return db.prepare('SELECT * FROM activity ORDER BY created_at DESC LIMIT ?').all(limit) as ActivityItem[];
}

export function getUpcomingEvents(db: Database.Database, limit = 5): VEvent[] {
  return db
    .prepare(
      `SELECT e.id, e.title, e.summary, e.description, e.category, e.location, e.city, e.start_at, e.end_at,
              e.capacity, e.cover_color, e.status, e.requirements, e.organizer, e.owner_user_id,
              e.organization_id, e.require_kyc,
              e.checkin_required, e.geofence_enabled, e.checkin_lat, e.checkin_lng, e.checkin_radius_m,
              e.allowance_type, e.allowance_amount, e.allowance_budget, e.allowance_note, e.allowed_payout_methods,
              e.created_at, e.updated_at,
              (SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id) AS registered_count,
              (SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id AND r.status IN ('approved','pending')) AS occupied_count,
              (SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id AND r.status='approved') AS approved_count
       FROM events e WHERE e.start_at > datetime('now') AND e.status IN ('open','ongoing')
       ORDER BY e.start_at ASC LIMIT ?`,
    )
    .all(limit) as VEvent[];
}

export function getRecentRegistrations(db: Database.Database, limit = 6) {
  return db
    .prepare(
      `SELECT r.*, v.name AS volunteer_name, e.title AS event_title
       FROM registrations r JOIN volunteers v ON v.id=r.volunteer_id JOIN events e ON e.id=r.event_id
       ORDER BY r.created_at DESC LIMIT ?`,
    )
    .all(limit);
}
