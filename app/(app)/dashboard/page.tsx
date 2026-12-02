import Link from 'next/link';
import { getDb } from '@/lib/db';
import {
  getStats,
  getHoursTrend,
  getEventsByCategory,
  getVolunteerStatusDist,
  getTopVolunteers,
  getRecentActivity,
  getUpcomingEvents,
} from '@/lib/stats';
import { Kpi, KpiStrip } from '@/components/Kpi';
import { Panel } from '@/components/Panel';
import { LineChart, BarChart, RingChart } from '@/components/Charts';
import { BarList } from '@/components/BarList';
import { Icon } from '@/components/Icon';
import { Avatar } from '@/components/Avatar';
import { fmtHours, fmtNum, fmtDateTime, timeAgo, fmtDate, fmtTime } from '@/lib/format';
import type { ActivityItem, VEvent } from '@/lib/types';

export const dynamic = 'force-dynamic';

const ACTIVITY_ICON: Record<string, string> = {
  volunteer: 'user',
  event: 'calendar',
  registration: 'checkCircle',
  checkin: 'checkCircle',
  checkout: 'clock',
  hours: 'clock',
  announcement: 'bell',
  system: 'activity',
};

export default function DashboardPage() {
  const db = getDb();
  const stats = getStats(db);
  const trend = getHoursTrend(db, 12);
  const byCategory = getEventsByCategory(db).map((d) => ({ label: d.name, value: d.value }));
  const statusDist = getVolunteerStatusDist(db).map((d) => ({ label: d.name, value: d.value }));
  const topVolunteers = getTopVolunteers(db, 6).map((v) => ({ label: v.name, value: Math.round(v.hours * 10) / 10 }));
  const recentActivity = getRecentActivity(db, 7);
  const upcoming = getUpcomingEvents(db, 5);

  const trendMax = Math.max(...trend.map((t) => t.hours), 0);
  const finding =
    stats.registrations_pending > 0
      ? `${stats.registrations_pending} 条报名待审核，待审核报名已占用名额，请及时处理。`
      : `本月累计 ${fmtHours(stats.hours_this_month)} 小时活动参与，${stats.active_volunteers_this_month} 人参与。`;

  return (
    <>
      <div className="title-row">
        <div>
          <h1>工作台</h1>
          <div className="sub">{finding}</div>
        </div>
        <div className="actions">
          <Link href="/registrations" className="btn">
            <Icon name="checkCircle" /> 待审核报名
            {stats.registrations_pending ? ` ${stats.registrations_pending}` : ''}
          </Link>
          <Link href="/events" className="btn primary">
            <Icon name="plus" /> 发起活动
          </Link>
        </div>
      </div>

      <KpiStrip>
        <Kpi
          label="参与者总数"
          value={fmtNum(stats.volunteers_total)}
          caption={`活跃 ${fmtNum(stats.volunteers_active)} · 本月新增 ${fmtNum(stats.volunteers_new_this_month)}`}
        />
        <Kpi
          label="累计活动时长"
          value={fmtHours(stats.hours_total)}
          unit="时"
          caption={`本月 ${fmtHours(stats.hours_this_month)} 时`}
        />
        <Kpi
          label="报名中活动"
          value={fmtNum(stats.events_open)}
          caption={`共 ${fmtNum(stats.events_total)} 场 · 即将开始 ${fmtNum(stats.events_upcoming)}`}
        />
        <Kpi
          label="待审核报名"
          value={fmtNum(stats.registrations_pending)}
          caption={<span className={stats.registrations_pending ? 'down' : ''}>需要你处理</span>}
        />
      </KpiStrip>

      <div className="split" style={{ marginTop: 'var(--gap)' }}>
        <div style={{ display: 'grid', gap: 'var(--gap)', minWidth: 0 }}>
          <Panel
            title="参与时长趋势"
            meta="近 12 个月 · 单位：小时"
            action={
              <Link href="/reports" className="card-link">
                报表
              </Link>
            }
          >
            <div className="chart">
              <LineChart data={trend.map((t) => ({ label: t.label, value: t.hours }))} label="参与时长趋势" />
            </div>
            <div className="count-note" style={{ marginTop: 8 }}>
              区间内合计 {fmtHours(trend.reduce((s, t) => s + t.hours, 0))} 时 · 峰值 {fmtHours(trendMax)} 时
            </div>
          </Panel>

          <div className="split-2">
            <Panel title="活动分类" meta={`${byCategory.length} 类`}>
              <BarChart data={byCategory} height={190} label="活动分类" />
            </Panel>
            <Panel title="参与者状态" meta="全部">
              <RingChart data={statusDist} size={150} label="参与者状态" />
            </Panel>
          </div>

          <Panel title="时长排行" meta="累计时长 Top 6">
            <BarList data={topVolunteers} format={(v) => `${fmtHours(v)} 时`} />
          </Panel>
        </div>

        <aside style={{ display: 'grid', gap: 'var(--gap)', minWidth: 0 }}>
          <Panel
            title="即将开始"
            meta={`${upcoming.length}`}
            action={
              <Link href="/events" className="card-link">
                全部活动
              </Link>
            }
          >
            {upcoming.length === 0 ? (
              <div className="empty">近期暂无新活动。可发起一场。</div>
            ) : (
              <div className="rows">
                {upcoming.map((e: VEvent) => (
                  <Link key={e.id} href={`/events/${e.id}`} className="row" style={{ textDecoration: 'none', color: 'inherit' }}>
                    <span
                      aria-hidden="true"
                      style={{ width: 4, height: 34, borderRadius: 2, background: 'var(--accent)', flex: 'none' }}
                    />
                    <span style={{ minWidth: 0, flex: 1 }}>
                      <span style={{ display: 'block', fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {e.title}
                      </span>
                      <span className="sub num" style={{ color: 'var(--muted)', fontSize: 12 }}>
                        {fmtDate(e.start_at)} {fmtTime(e.start_at)} · {e.location ?? e.city ?? '待定'}
                      </span>
                    </span>
                    <span className="num" style={{ fontSize: 12, color: 'var(--muted)', flex: 'none' }}>
                      {e.occupied_count ?? e.approved_count ?? 0}
                      {e.capacity ? ` / ${e.capacity}` : ''}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </Panel>

          <Panel title="最近动态" meta="实时">
            {recentActivity.length === 0 ? (
              <div className="empty">暂无动态。</div>
            ) : (
              <div className="rows">
                {recentActivity.map((a: ActivityItem) => (
                  <div key={a.id} className="row" style={{ alignItems: 'flex-start' }}>
                    <span style={{ color: 'var(--muted)', marginTop: 1 }}>
                      <Icon name={(ACTIVITY_ICON[a.type] as never) ?? 'activity'} size={15} />
                    </span>
                    <span style={{ minWidth: 0, flex: 1 }}>
                      <span style={{ display: 'block', fontSize: 13 }}>{a.message}</span>
                      <span className="num" style={{ display: 'block', fontSize: 11, color: 'var(--faint)' }}>{timeAgo(a.created_at)}</span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </aside>
      </div>
    </>
  );
}
