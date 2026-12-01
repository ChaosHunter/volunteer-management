import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getDb } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { getOwnVolunteer } from '@/lib/volunteer';
import { fmtDate, fmtTime, fmtHours } from '@/lib/format';
import { RegPill, VolunteerPill } from '@/components/Pill';
import { Kpi, KpiStrip } from '@/components/Kpi';
import { Avatar } from '@/components/Avatar';
import { CancelRegistration } from '@/components/CancelRegistration';
import type { Registration, HoursRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function PortalMy() {
  const session = await getSession();
  if (!session) redirect('/login?next=/portal/my');
  const db = getDb();
  const own = getOwnVolunteer(db, session.uid);

  const registrations = own
    ? (db
        .prepare(
          `SELECT r.*, e.title AS event_title, e.start_at AS event_start_at, e.location AS event_location
           FROM registrations r JOIN events e ON e.id = r.event_id WHERE r.volunteer_id = ? ORDER BY e.start_at DESC`,
        )
        .all(own.id) as Registration[])
    : [];
  const hours = own ? (db.prepare('SELECT * FROM hours_records WHERE volunteer_id = ? ORDER BY date DESC LIMIT 12').all(own.id) as HoursRecord[]) : [];
  const totalHours = own ? (db.prepare('SELECT COALESCE(SUM(hours),0) AS s FROM hours_records WHERE volunteer_id = ?').get(own.id) as { s: number }).s : 0;

  const canCancel = (r: Registration) => (r.status === 'pending' || r.status === 'approved') && !r.checked_in_at;

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 20 }}>
        <Avatar name={session.name} size="lg" />
        <div style={{ minWidth: 0 }}><h1 style={{ fontSize: 22, margin: 0 }}>我的空间</h1><div style={{ color: 'var(--muted)', fontSize: 13, overflowWrap: 'anywhere' }}>{session.name} · {session.email}</div></div>
        {own ? <span style={{ marginLeft: 'auto' }}><VolunteerPill status={own.status as never} /></span> : null}
      </div>

      {own?.status === 'pending' ? (
        <div className="count-note" style={{ marginBottom: 12 }}>档案待审核，不影响报名；组织者会尽快确认。</div>
      ) : null}

      <KpiStrip>
        <Kpi label="累计志愿时长" value={fmtHours(totalHours)} unit="时" />
        <Kpi label="报名活动" value={registrations.length} />
        <Kpi label="已通过" value={registrations.filter((r) => r.status === 'approved').length} />
        <Kpi label="待审核" value={registrations.filter((r) => r.status === 'pending').length} />
      </KpiStrip>

      {!own ? (
        <div className="panel" style={{ marginTop: 16, padding: 16, fontSize: 13, color: 'var(--muted)' }}>
          你还没有志愿者档案。<Link href="/portal/events" style={{ color: 'var(--accent)' }}>去报名一个活动</Link>即可自动建立。
        </div>
      ) : null}

      <section className="panel section" style={{ marginTop: 16, padding: 0, overflow: 'hidden' }}>
        <header style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)' }}><h2 style={{ fontSize: 15, margin: 0 }}>我的报名</h2></header>
        {registrations.length === 0 ? (
          <div className="empty" style={{ margin: 16 }}>暂无报名。<Link href="/portal/events" style={{ color: 'var(--accent)' }}>去活动大厅看看</Link></div>
        ) : (
          <div className="table-wrap">
            <table className="t-portal-regs t-cards" aria-label="我的报名">
              <thead><tr><th>活动</th><th>时间</th><th>地点</th><th>状态</th><th className="n">时长</th><th aria-label="操作" /></tr></thead>
              <tbody>
                {registrations.map((r) => (
                  <tr key={r.id}>
                    <td style={{ fontWeight: 500 }}><Link href={`/portal/events/${r.event_id}`}>{r.event_title}</Link></td>
                    <td style={{ whiteSpace: 'nowrap', fontSize: 12 }}>{r.event_start_at ? `${fmtDate(r.event_start_at)} ${fmtTime(r.event_start_at)}` : '—'}</td>
                    <td style={{ fontSize: 12 }}>{r.event_location ?? '—'}</td>
                    <td>
                      {r.checked_out_at ? <span className="pill pos">已完成</span> : r.checked_in_at ? <span className="pill pos">已签到</span> : <RegPill status={r.status} />}
                    </td>
                    <td className="n num">{r.hours ? `${fmtHours(r.hours)} 时` : '—'}</td>
                    <td className="n">{canCancel(r) ? <CancelRegistration registrationId={r.id} /> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel section" style={{ marginTop: 16, padding: 0, overflow: 'hidden' }}>
        <header style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)' }}><h2 style={{ fontSize: 15, margin: 0 }}>我的时长</h2></header>
        {hours.length === 0 ? (
          <div className="empty" style={{ margin: 16 }}>暂无时长记录。</div>
        ) : (
          <div className="table-wrap">
            <table className="t-portal-hours" aria-label="我的时长">
              <thead><tr><th>日期</th><th>项目</th><th>类型</th><th className="n">时长</th></tr></thead>
              <tbody>
                {hours.map((h) => (
                  <tr key={h.id}><td style={{ whiteSpace: 'nowrap' }}>{fmtDate(h.date)}</td><td>{h.title}</td><td style={{ whiteSpace: 'nowrap' }}>{h.type}</td><td className="n num" style={{ whiteSpace: 'nowrap' }}>{fmtHours(h.hours)} 时</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
