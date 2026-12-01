import Link from 'next/link';
import { getDb } from '@/lib/db';
import { getSetting } from '@/lib/settings';
import { fmtDate, fmtTime, fmtNum } from '@/lib/format';
import type { VEvent } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function PortalEvents({ searchParams }: { searchParams: Promise<{ q?: string; category?: string }> }) {
  const sp = await searchParams;
  const db = getDb();
  const q = (sp.q || '').trim();
  const category = sp.category || '';
  const selfSignupOpen = getSetting(db, 'allow_self_register', 'true') !== 'false';

  const where: string[] = ["e.status IN ('open','ongoing')"];
  const params: unknown[] = [];
  if (q) { where.push('(e.title LIKE ? OR e.location LIKE ? OR e.city LIKE ? OR e.category LIKE ?)'); const l = `%${q}%`; params.push(l, l, l, l); }
  if (category) { where.push('e.category = ?'); params.push(category); }

  const events = db
    .prepare(
      `SELECT e.*, (SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id AND r.status IN ('approved','pending')) AS occupied_count,
              (SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id AND r.status='approved') AS approved_count
       FROM events e WHERE ${where.join(' AND ')} ORDER BY e.start_at ASC`,
    )
    .all(...params) as VEvent[];

  const categories = (db.prepare("SELECT DISTINCT category FROM events WHERE status IN ('open','ongoing') ORDER BY category").all() as { category: string }[]).map((c) => c.category);

  return (
    <>
      <h1 style={{ fontSize: 24, margin: '0 0 4px' }}>活动大厅</h1>
      <p style={{ color: 'var(--muted)', marginTop: 4, marginBottom: 18 }}>
        {selfSignupOpen ? '选择感兴趣的活动，登录后即可报名。' : '当前未开放自助报名，请联系组织者报名。'}
        共 {fmtNum(events.length)} 场。
      </p>

      <form method="get" className="toolbar">
        <div className="search" style={{ flex: 1, maxWidth: 320 }}>
          <input className="input" name="q" defaultValue={q} placeholder="搜索活动、地点、分类" />
        </div>
        <select className="input" name="category" defaultValue={category} style={{ width: 150 }}>
          <option value="">全部分类</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <button className="btn" type="submit">筛选</button>
      </form>

      {events.length === 0 ? (
        <div className="empty">没有符合条件的活动。</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 300px), 1fr))', gap: 16 }}>
          {events.map((e) => {
            const reg = e.occupied_count ?? e.approved_count ?? 0;
            const cap = e.capacity ?? 0;
            const full = cap > 0 && reg >= cap;
            return (
              <Link key={e.id} href={`/portal/events/${e.id}`} className="panel" style={{ padding: 18, display: 'block', color: 'inherit' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span className="pill" style={{ height: 20, fontSize: 11 }}>{e.category}</span>
                  <span className={`pill ${full ? 'neg' : ''}`} style={{ height: 20, fontSize: 11 }} title="已报名人数含待审核">{cap ? `${reg}/${cap}` : `${reg} 人`}{full ? ' 已满' : ''}</span>
                </div>
                <h3 style={{ fontSize: 15, margin: '10px 0 6px' }}>{e.title}</h3>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>{fmtDate(e.start_at)} {fmtTime(e.start_at)} · {e.location ?? e.city ?? '待定'}</div>
                {e.summary ? <p style={{ fontSize: 12, color: 'var(--muted)', margin: '8px 0 0', lineHeight: 1.6 }}>{e.summary}</p> : null}
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
