import { getDb } from '@/lib/db';
import { getStats, getHoursTrend, getEventsByCategory, getVolunteerStatusDist, getTopVolunteers } from '@/lib/stats';
import { getOrgName } from '@/lib/settings';
import { Kpi, KpiStrip } from '@/components/Kpi';
import { Panel } from '@/components/Panel';
import { LineChart, BarChart, RingChart } from '@/components/Charts';
import { ExportButton } from '@/components/ExportButton';
import { VolunteerPill } from '@/components/Pill';
import { fmtHours, fmtNum, fmtDate } from '@/lib/format';
import type { VolunteerStatus } from '@/lib/types';

export const dynamic = 'force-dynamic';

const STATUS_LABELS: Record<string, string> = {
  active: '活跃',
  pending: '待审核',
  inactive: '停用',
  blacklisted: '黑名单',
};

export default function ReportsPage() {
  const db = getDb();
  const orgName = getOrgName(db);
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const stats = getStats(db);
  const trend = getHoursTrend(db, 12);
  const byCategory = getEventsByCategory(db).map((d) => ({ label: d.name, value: d.value }));
  const statusDist = getVolunteerStatusDist(db).map((d) => ({ label: d.name, value: d.value }));
  const topVolunteers = getTopVolunteers(db, 50);

  const volunteerRows = db
    .prepare(
      `SELECT v.name, v.city, v.org, v.status, COALESCE(SUM(h.hours),0) AS hours, COUNT(DISTINCT h.event_id) AS events
       FROM volunteers v LEFT JOIN hours_records h ON h.volunteer_id=v.id GROUP BY v.id ORDER BY hours DESC`,
    )
    .all() as { name: string; city: string | null; org: string | null; status: string; hours: number; events: number }[];

  const hoursRows = db
    .prepare('SELECT v.name AS volunteer, h.title, h.type, h.hours, h.date FROM hours_records h JOIN volunteers v ON v.id=h.volunteer_id ORDER BY h.date DESC')
    .all() as { volunteer: string; title: string; type: string; hours: number; date: string }[];

  const hoursThisYear = db
    .prepare("SELECT COALESCE(SUM(hours),0) AS s FROM hours_records WHERE date >= date('now','start of year')")
    .get() as { s: number };

  return (
    <>
      <div className="title-row">
        <div><h1>报表</h1><div className="sub">{orgName} · 志愿服务数据汇总 · 全部来自真实记录</div></div>
        <div className="actions">
          <ExportButton filename={`志愿者报表-${today}.csv`} header={['姓名', '城市', '组织', '状态', '累计时长', '参与活动']} rows={volunteerRows.map((r) => [r.name, r.city ?? '', r.org ?? '', STATUS_LABELS[r.status] ?? r.status, Math.round(r.hours * 10) / 10, r.events])} label="导出志愿者" />
          <ExportButton filename={`时长明细-${today}.csv`} header={['志愿者', '项目', '类型', '时长', '日期']} rows={hoursRows.map((r) => [r.volunteer, r.title, r.type, r.hours, r.date])} label="导出时长明细" />
        </div>
      </div>

      <KpiStrip>
        <Kpi label="志愿者总数" value={fmtNum(stats.volunteers_total)} caption={`活跃 ${fmtNum(stats.volunteers_active)}`} />
        <Kpi label="累计时长" value={fmtHours(stats.hours_total)} unit="时" caption={`今年 ${fmtHours(hoursThisYear.s)} 时`} />
        <Kpi label="活动总数" value={fmtNum(stats.events_total)} caption={`报名中 ${fmtNum(stats.events_open)}`} />
        <Kpi label="总报名" value={fmtNum(stats.registrations_total)} caption={`已签到 ${fmtNum(stats.checkins_total)}`} />
      </KpiStrip>

      <div className="split-2" style={{ marginTop: 'var(--gap)' }}>
        <Panel title="志愿时长趋势" meta="近 12 个月 · 小时">
          <LineChart data={trend.map((t) => ({ label: t.label, value: t.hours }))} height={220} label="志愿时长趋势" />
        </Panel>
        <Panel title="活动分类分布" meta={`${byCategory.length} 类`}>
          <BarChart data={byCategory} height={220} label="活动分类分布" />
        </Panel>
      </div>

      <div className="split-2" style={{ marginTop: 'var(--gap)' }}>
        <Panel title="志愿者状态" meta="全部">
          <RingChart data={statusDist} size={160} label="志愿者状态" />
        </Panel>
        <Panel title="时长排行" meta={`Top ${Math.min(10, topVolunteers.length)}`}>
          <div className="table-wrap">
            <table className="t-rank" aria-label="时长排行">
              <thead><tr><th>排名</th><th>姓名</th><th>城市</th><th className="n">活动</th><th className="n">累计时长</th></tr></thead>
              <tbody>
                {topVolunteers.length === 0 ? (
                  <tr><td colSpan={5}><div className="empty">暂无数据。</div></td></tr>
                ) : topVolunteers.slice(0, 10).map((v, i) => (
                  <tr key={v.id}>
                    <td className="num" style={{ color: 'var(--muted)' }}>{i + 1}</td>
                    <td style={{ fontWeight: 500 }}>{v.name}</td>
                    <td>{v.city ?? '—'}</td>
                    <td className="n num">{v.events_count}</td>
                    <td className="n num">{fmtHours(v.hours)}<small style={{ color: 'var(--muted)' }}> 时</small></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>

      <Panel title="志愿者明细" meta={`${volunteerRows.length} 人`} className="section">
        <div className="table-wrap">
          <table className="t-report-detail" aria-label="志愿者明细">
            <thead><tr><th>姓名</th><th>城市</th><th>组织</th><th>状态</th><th className="n">参与活动</th><th className="n">累计时长</th></tr></thead>
            <tbody>
              {volunteerRows.length === 0 ? (
                <tr><td colSpan={6}><div className="empty">暂无数据。</div></td></tr>
              ) : volunteerRows.map((r, i) => (
                <tr key={i}>
                  <td style={{ fontWeight: 500 }}>{r.name}</td><td>{r.city ?? '—'}</td><td>{r.org ?? '—'}</td>
                  <td><VolunteerPill status={r.status as VolunteerStatus} /></td>
                  <td className="n num">{r.events}</td><td className="n num">{fmtHours(r.hours)}<small style={{ color: 'var(--muted)' }}> 时</small></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <p className="count-note" style={{ marginTop: 16 }}>数据更新于 {today} · 所有数字均由明细记录实时累加。</p>
    </>
  );
}
