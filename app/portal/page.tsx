import Link from 'next/link';
import { getDb } from '@/lib/db';
import { getStats, getUpcomingEvents } from '@/lib/stats';
import { getOrgName } from '@/lib/settings';
import { getSession } from '@/lib/auth';
import { fmtDate, fmtTime, fmtHours, fmtNum } from '@/lib/format';
import { Icon } from '@/components/Icon';
import type { Announcement, VEvent } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function PortalHome() {
  const db = getDb();
  const session = await getSession();
  const stats = getStats(db);
  const orgName = getOrgName(db);
  const publicEventCount = (db.prepare("SELECT COUNT(*) AS c FROM events WHERE status IN ('open','ongoing','finished')").get() as { c: number }).c;
  const upcoming = getUpcomingEvents(db, 6);
  const announcements = db.prepare('SELECT * FROM announcements WHERE published=1 ORDER BY pinned DESC, created_at DESC LIMIT 4').all() as Announcement[];

  return (
    <>
      <section className="portal-hero">
        <h1 className="portal-hero-title">高效组织与参与每一场精彩线下活动</h1>
        <p>
          浏览并报名各类社群、运动、沙龙与市集活动，支持一键导航到场、定位/扫码签到以及行前日历提醒。主办方也可快捷入驻发起活动。欢迎来到{orgName}。
        </p>
        <div className="portal-hero-actions">
          <Link href="/portal/events" className="btn primary"><Icon name="calendar" /> 浏览活动</Link>
          <Link href="/portal/organizer-apply" className="btn">组织者快速入驻</Link>
          {session ? <Link href="/portal/my" className="btn">我的空间</Link> : <Link href="/portal/register" className="btn">注册成为参与者</Link>}
        </div>
      </section>

      <div className="kpis kpi-row" style={{ marginBottom: 24 }}>
        <div className="kpi"><div className="kpi-label">活跃参与者</div><div className="kpi-value num">{fmtNum(stats.volunteers_active)}</div></div>
        <div className="kpi"><div className="kpi-label">活动总数</div><div className="kpi-value num">{fmtNum(publicEventCount)}</div></div>
        <div className="kpi"><div className="kpi-label">累计活动时长</div><div className="kpi-value num">{fmtHours(stats.hours_total)}<small> 时</small></div></div>
        <div className="kpi"><div className="kpi-label">即将开始</div><div className="kpi-value num">{fmtNum(stats.events_upcoming)}</div></div>
      </div>

      <section style={{ marginBottom: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 14 }}>
          <h2 style={{ fontSize: 18, margin: 0 }}>即将开始的活动</h2>
          <Link href="/portal/events" className="card-link">全部活动</Link>
        </div>
        {upcoming.length === 0 ? (
          <div className="empty">近期暂无新活动。</div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 300px), 1fr))', gap: 16 }}>
            {upcoming.map((e: VEvent) => <EventCard key={e.id} e={e} />)}
          </div>
        )}
      </section>

      {announcements.length > 0 ? (
        <section>
          <h2 style={{ fontSize: 18, margin: '0 0 14px' }}>平台公告</h2>
          <div style={{ display: 'grid', gap: 10 }}>
            {announcements.map((a) => (
              <div key={a.id} className="panel" style={{ padding: 16 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  {a.pinned ? <span className="pill warn" style={{ height: 20, fontSize: 11 }}>置顶</span> : null}
                  <strong style={{ fontSize: 14 }}>{a.title}</strong>
                </div>
                <p style={{ fontSize: 13, color: 'var(--muted)', margin: '6px 0 0', lineHeight: 1.6 }}>{a.body}</p>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}

function EventCard({ e }: { e: VEvent }) {
  const reg = e.occupied_count ?? e.approved_count ?? 0;
  const cap = e.capacity ?? 0;
  return (
    <Link href={`/portal/events/${e.id}`} className="panel event-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <span className="pill" style={{ height: 20, fontSize: 11 }}>{e.category}</span>
        <span className="num" style={{ fontSize: 12, color: 'var(--muted)' }}>{cap ? `${reg} / ${cap}` : `${reg} 人`}</span>
      </div>
      <h3>{e.title}</h3>
      <div className="event-meta num">{fmtDate(e.start_at)} {fmtTime(e.start_at)} · {e.location ?? e.city ?? '待定'}</div>
      {e.summary ? <p className="event-summary">{e.summary}</p> : null}
    </Link>
  );
}
