import { getDb } from '@/lib/db';
import {
  getStats,
  getHoursTrend,
  getEventsByCategory,
  getVolunteerStatusDist,
  getTopVolunteers,
  getRecentActivity,
  getUpcomingEvents,
  getRecentRegistrations,
} from '@/lib/stats';
import { requireAuth, ok, bad } from '@/lib/api-helpers';

export async function GET() {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const db = getDb();
  return ok({
    stats: getStats(db),
    trend: getHoursTrend(db, 12),
    byCategory: getEventsByCategory(db),
    statusDist: getVolunteerStatusDist(db),
    topVolunteers: getTopVolunteers(db, 6),
    recentActivity: getRecentActivity(db, 8),
    upcomingEvents: getUpcomingEvents(db, 5),
    recentRegistrations: getRecentRegistrations(db, 6),
  });
}
