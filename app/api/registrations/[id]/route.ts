import { getDb, logActivity } from '@/lib/db';
import { requireAuth, ok, bad } from '@/lib/api-helpers';

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const { id } = await params;
  const body = await req.json();
  const db = getDb();
  const existing = db.prepare('SELECT * FROM registrations WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return bad('未找到该报名记录', 404);

  const fields: string[] = [];
  const values: unknown[] = [];
  if ('status' in body) {
    fields.push('status = ?');
    values.push(body.status);
  }
  if ('note' in body) {
    fields.push('note = ?');
    values.push(body.note ?? null);
  }
  if ('hours' in body) {
    fields.push('hours = ?');
    values.push(Number(body.hours ?? 0) || 0);
  }
  if (fields.length === 0) return ok({ ok: true });
  values.push(id);
  db.prepare(`UPDATE registrations SET ${fields.join(', ')} WHERE id = ?`).run(...values);

  if (body.status) {
    const names = db
      .prepare('SELECT v.name AS vn, e.title AS et FROM volunteers v, events e WHERE v.id=? AND e.id=?')
      .get(existing.volunteer_id, existing.event_id) as { vn: string; et: string } | undefined;
    const label = body.status === 'approved' ? '审核通过' : body.status === 'rejected' ? '已拒绝' : '已取消';
    logActivity(db, 'registration', `${names?.vn ?? '志愿者'} 报名「${names?.et ?? ''}」${label}`, session.name);
  }
  return ok({ ok: true });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const { id } = await params;
  const db = getDb();
  db.prepare('DELETE FROM registrations WHERE id = ?').run(id);
  return ok({ ok: true });
}
