import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/lib/db';
import { fmtDate, fmtHours, fmtNum, timeAgo } from '@/lib/format';
import { Avatar } from '@/components/Avatar';
import { VolunteerPill, RegPill } from '@/components/Pill';
import { Kpi, KpiStrip } from '@/components/Kpi';
import { Panel } from '@/components/Panel';
import type { Volunteer, HoursRecord, Registration } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function VolunteerDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();

  const volunteer = db
    .prepare(
      `SELECT v.*, COALESCE(SUM(h.hours),0) AS hours, COUNT(DISTINCT h.event_id) AS events_count
       FROM volunteers v LEFT JOIN hours_records h ON h.volunteer_id = v.id WHERE v.id = ? GROUP BY v.id`,
    )
    .get(id) as (Volunteer & { skills: string; interests: string }) | undefined;

  if (!volunteer) notFound();

  const skills = safeJson(volunteer.skills);
  const interests = safeJson(volunteer.interests);
  const hours = db.prepare('SELECT * FROM hours_records WHERE volunteer_id = ? ORDER BY date DESC LIMIT 12').all(id) as HoursRecord[];
  const registrationCount = db.prepare('SELECT COUNT(*) AS c FROM registrations WHERE volunteer_id = ?').get(id) as { c: number };
  const registrations = db
    .prepare(
      `SELECT r.*, e.title AS event_title, e.start_at AS event_start_at, e.location AS event_location
       FROM registrations r JOIN events e ON e.id = r.event_id WHERE r.volunteer_id = ? ORDER BY r.created_at DESC LIMIT 10`,
    )
    .all(id) as Registration[];

  return (
    <>
      <div className="title-row">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
          <Avatar name={volunteer.name} size="lg" />
          <div style={{ minWidth: 0 }}>
            <h1>{volunteer.name}</h1>
            <div className="sub">
              {volunteer.title ?? '参与者'} · {volunteer.org ?? '—'} · {volunteer.city ?? '—'} · 加入 {fmtDate(volunteer.joined_at)}
            </div>
          </div>
        </div>
        <div className="actions">
          <Link href="/volunteers" className="btn">返回列表</Link>
          <VolunteerPill status={volunteer.status} />
        </div>
      </div>

      <KpiStrip>
        <Kpi label="累计时长" value={fmtHours(volunteer.hours ?? 0)} unit="时" />
        <Kpi label="参与活动" value={fmtNum(volunteer.events_count ?? 0)} unit="场" />
        <Kpi label="报名记录" value={fmtNum(registrationCount.c)} />
        <Kpi label="状态" value={<span style={{ fontSize: 16 }}>{statusLabel(volunteer.status)}</span>} />
      </KpiStrip>

      <div className="split-2" style={{ marginTop: 'var(--gap)' }}>
        <Panel title="基本信息">
          <dl style={{ display: 'grid', gridTemplateColumns: '90px 1fr', rowGap: 10, columnGap: 12, fontSize: 13, margin: 0 }}>
            <dt style={{ color: 'var(--muted)' }}>电话</dt><dd style={{ margin: 0 }}>{volunteer.phone ?? '—'}</dd>
            <dt style={{ color: 'var(--muted)' }}>邮箱</dt><dd style={{ margin: 0 }}>{volunteer.email ?? '—'}</dd>
            <dt style={{ color: 'var(--muted)' }}>性别</dt><dd style={{ margin: 0 }}>{volunteer.gender ?? '—'}</dd>
            <dt style={{ color: 'var(--muted)' }}>技能</dt>
            <dd style={{ margin: 0, display: 'flex', gap: 4, flexWrap: 'wrap' }}>{skills.length ? skills.map((s) => <span key={s} className="pill" style={{ height: 20, fontSize: 11 }}>{s}</span>) : '—'}</dd>
            <dt style={{ color: 'var(--muted)' }}>兴趣</dt>
            <dd style={{ margin: 0, display: 'flex', gap: 4, flexWrap: 'wrap' }}>{interests.length ? interests.map((s) => <span key={s} className="pill" style={{ height: 20, fontSize: 11 }}>{s}</span>) : '—'}</dd>
            <dt style={{ color: 'var(--muted)' }}>备注</dt><dd style={{ margin: 0 }}>{volunteer.note ?? '—'}</dd>
          </dl>
        </Panel>

        <Panel title="最近报名" meta={`${registrations.length}`}>
          {registrations.length === 0 ? (
            <div className="empty">暂无报名记录。</div>
          ) : (
            <div className="rows">
              {registrations.map((r) => (
                <div key={r.id} className="row">
                  <span style={{ minWidth: 0, flex: 1 }}>
                    <Link href={`/events/${r.event_id}`} style={{ fontWeight: 500 }}>{r.event_title}</Link>
                    <span className="sub" style={{ display: 'block', fontSize: 12, color: 'var(--muted)' }}>{fmtDate(r.event_start_at)} · {r.event_location ?? '—'}</span>
                  </span>
                  <RegPill status={r.status} />
                  {r.hours ? <span className="num" style={{ fontSize: 12, color: 'var(--muted)', minWidth: 38, textAlign: 'right' }}>{fmtHours(r.hours)} 时</span> : <span style={{ minWidth: 38 }} />}
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <Panel title="时长记录" meta="最近 12 条" className="section" >
        {hours.length === 0 ? (
          <div className="empty">暂无时长记录。</div>
        ) : (
          <div className="table-wrap">
            <table className="t-volunteer-hours" aria-label="时长记录">
              <thead>
                <tr><th>日期</th><th>项目</th><th>类型</th><th className="n">时长</th></tr>
              </thead>
              <tbody>
                {hours.map((h) => (
                  <tr key={h.id}>
                    <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(h.date)}</td>
                    <td>{h.title}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{h.type}</td>
                    <td className="n num" style={{ whiteSpace: 'nowrap' }}>{fmtHours(h.hours)}<small style={{ color: 'var(--muted)' }}> 时</small></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}

function safeJson(s: string): string[] {
  try { const v = JSON.parse(s); return Array.isArray(v) ? v : []; } catch { return []; }
}
function statusLabel(s: string): string {
  return s === 'active' ? '活跃' : s === 'pending' ? '待审核' : s === 'inactive' ? '停用' : s === 'blacklisted' ? '黑名单' : s;
}
