import { getDb } from '@/lib/db';
import { requireAuth, ok, bad } from '@/lib/api-helpers';

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (!session) return bad('未登录', 401);
  const { id } = await params;
  const db = getDb();
  db.prepare('DELETE FROM hours_records WHERE id = ?').run(id);
  return ok({ ok: true });
}
