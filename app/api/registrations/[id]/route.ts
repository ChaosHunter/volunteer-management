import { getDb, logActivity } from '@/lib/db';
import { requireAuth, ok, bad, readJson, isOneOf, optionalText } from '@/lib/api-helpers';
import { syncRegistrationHours } from '@/lib/hours';
import type { RegStatus } from '@/lib/types';

const REG_STATUSES: readonly RegStatus[] = ['pending', 'approved', 'rejected', 'cancelled'];
const STATUS_LABEL: Record<RegStatus, string> = {
  pending: '待审核',
  approved: '审核通过',
  rejected: '已拒绝',
  cancelled: '已取消',
};

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const { id } = await params;
  const body = await readJson(req);
  if (!body) return bad('请求格式错误');
  const db = getDb();
  const existing = db.prepare('SELECT * FROM registrations WHERE id = ?').get(id) as
    | Record<string, unknown> & {
        volunteer_id: string;
        event_id: string;
        status: RegStatus;
        checked_in_at: string | null;
        checked_out_at: string | null;
      }
    | undefined;
  if (!existing) return bad('未找到该报名记录', 404);

  let status: RegStatus | undefined;
  if ('status' in body) {
    if (!isOneOf(body.status, REG_STATUSES)) return bad('报名状态不正确');
    status = body.status;
  }
  const note = 'note' in body ? optionalText(body.note, 2000) : undefined;
  if (note === undefined && 'note' in body) return bad('备注过长');

  let hours: number | undefined;
  if ('hours' in body) {
    hours = Number(body.hours ?? 0);
    if (!Number.isFinite(hours) || hours < 0 || hours > 1000) return bad('时长必须在 0 到 1000 之间');
    if (!existing.checked_out_at) return bad('请先签退再调整时长', 409);
  }

  if (status && status !== 'approved' && existing.checked_in_at) {
    return bad('已签到的报名不能改为该状态', 409);
  }
  if (status === 'approved' && existing.status !== 'approved') {
    const event = db.prepare('SELECT capacity FROM events WHERE id = ?').get(existing.event_id) as
      | { capacity: number }
      | undefined;
    if (event && event.capacity > 0) {
      const used = db
        .prepare(
          "SELECT COUNT(*) AS c FROM registrations WHERE event_id = ? AND id != ? AND status IN ('approved','pending')",
        )
        .get(existing.event_id, id) as { c: number };
      if (used.c >= event.capacity) return bad('活动名额已满', 409);
    }
  }

  const fields: string[] = [];
  const values: unknown[] = [];
  if (status) {
    fields.push('status = ?');
    values.push(status);
  }
  if ('note' in body) {
    fields.push('note = ?');
    values.push(note ?? null);
  }
  if (hours !== undefined) {
    fields.push('hours = ?');
    values.push(hours);
  }
  if (fields.length === 0) return ok({ ok: true });
  values.push(id);

  db.transaction(() => {
    db.prepare(`UPDATE registrations SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    if (hours !== undefined) syncRegistrationHours(db, id, hours);
    if (status) {
      const names = db
        .prepare('SELECT v.name AS vn, e.title AS et FROM volunteers v, events e WHERE v.id=? AND e.id=?')
        .get(existing.volunteer_id, existing.event_id) as { vn: string; et: string } | undefined;
      logActivity(
        db,
        'registration',
        `${names?.vn ?? '志愿者'} 报名「${names?.et ?? ''}」${STATUS_LABEL[status]}`,
        session.name,
      );
    }
  }).immediate();
  return ok({ ok: true });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  if (session.role === 'volunteer') return bad('需要组织者或管理员权限', 403);
  const { id } = await params;
  const db = getDb();
  const existing = db
    .prepare(
      `SELECT r.id, r.checked_in_at, v.name AS volunteer_name, e.title AS event_title
       FROM registrations r JOIN volunteers v ON v.id = r.volunteer_id JOIN events e ON e.id = r.event_id
       WHERE r.id = ?`,
    )
    .get(id) as
    | { id: string; checked_in_at: string | null; volunteer_name: string; event_title: string }
    | undefined;
  if (!existing) return bad('未找到该报名记录', 404);
  if (existing.checked_in_at) return bad('已签到的报名不能直接删除，请先处理时长记录', 409);
  db.transaction(() => {
    db.prepare('DELETE FROM registrations WHERE id = ?').run(id);
    logActivity(db, 'registration', `删除 ${existing.volunteer_name} 的报名「${existing.event_title}」`, session.name);
  }).immediate();
  return ok({ ok: true });
}
