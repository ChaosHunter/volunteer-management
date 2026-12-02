import { getDb } from '@/lib/db';
import { requireAuth, ok, bad } from '@/lib/api-helpers';

export async function GET(req: Request) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);

  const url = new URL(req.url);
  const limit = Math.max(1, Math.min(200, Number(url.searchParams.get('limit') || 50) || 50));
  const db = getDb();

  const logs =
    session.role === 'admin'
      ? db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?').all(limit)
      : db
          .prepare(
            `SELECT * FROM audit_logs
             WHERE actor_id = ?
                OR (target_type = 'event' AND target_id IN (SELECT id FROM events WHERE owner_user_id = ?))
             ORDER BY created_at DESC LIMIT ?`,
          )
          .all(session.uid, session.uid, limit);

  return ok({ logs });
}
