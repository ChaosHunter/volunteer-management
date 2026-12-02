import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getDb } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { getOwnVolunteer } from '@/lib/volunteer';
import { getRecentNoShowCount } from '@/lib/conflict';
import { getIntSetting } from '@/lib/settings';
import { fmtDate, fmtHours } from '@/lib/format';
import { KycPill, VolunteerPill } from '@/components/Pill';
import { Kpi, KpiStrip } from '@/components/Kpi';
import { Avatar } from '@/components/Avatar';
import { PortalMyInteractive } from '@/components/PortalMyInteractive';
import type { Registration, HoursRecord, KycStatus } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function PortalMy() {
  const session = await getSession();
  if (!session) redirect('/login?next=/portal/my');
  const db = getDb();

  const userRow = db.prepare('SELECT kyc_status FROM users WHERE id = ?').get(session.uid) as
    | { kyc_status: KycStatus }
    | undefined;
  const kycStatus = userRow?.kyc_status ?? 'unverified';

  const own = getOwnVolunteer(db, session.uid);

  const registrations = own
    ? (db
        .prepare(
          `SELECT r.*, e.title AS event_title, e.start_at AS event_start_at, e.end_at AS event_end_at,
                  e.location AS event_location, e.city AS event_city, e.checkin_required AS event_checkin_required,
                  e.geofence_enabled AS event_geofence_enabled, e.checkin_lat AS event_checkin_lat,
                  e.checkin_lng AS event_checkin_lng, e.checkin_radius_m AS event_checkin_radius_m,
                  e.allowance_type AS event_allowance_type, e.allowance_amount AS event_allowance_amount,
                  d.id AS disbursement_id, d.status AS disbursement_status, d.amount AS disbursement_amount,
                  d.disburse_note, d.volunteer_feedback
           FROM registrations r
           JOIN events e ON e.id = r.event_id
           LEFT JOIN allowance_disbursements d ON d.registration_id = r.id
           WHERE r.volunteer_id = ?
           ORDER BY r.created_at DESC`,
        )
        .all(own.id) as Registration[])
    : [];
  const hours = own
    ? (db.prepare('SELECT * FROM hours_records WHERE volunteer_id = ? ORDER BY date DESC LIMIT 12').all(own.id) as HoursRecord[])
    : [];
  const totalHours = own
    ? (db.prepare('SELECT COALESCE(SUM(hours),0) AS s FROM hours_records WHERE volunteer_id = ?').get(own.id) as { s: number }).s
    : 0;
  const noShowCount = own ? getRecentNoShowCount(db, own.id) : 0;
  const maxNoShow = getIntSetting(db, 'max_no_show_90d', 3, 0, 20);

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 20, flexWrap: 'wrap' }}>
        <Avatar name={session.name} size="lg" />
        <div style={{ minWidth: 0 }}>
          <h1 style={{ fontSize: 22, margin: 0 }}>我的空间</h1>
          <div style={{ color: 'var(--muted)', fontSize: 13, overflowWrap: 'anywhere' }}>
            {session.name} · {session.email}
          </div>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <KycPill status={kycStatus} />
          {own ? <VolunteerPill status={own.status as never} /> : null}
        </div>
      </div>

      {own?.status === 'pending' ? (
        <div className="count-note" style={{ marginBottom: 12 }}>
          成员档案待审核，组织者会尽快确认；完成实名认证后可自动激活成员状态。
        </div>
      ) : null}
      {maxNoShow > 0 && noShowCount >= maxNoShow ? (
        <div className="panel" style={{ marginBottom: 12, padding: 12, borderColor: 'var(--negative)', color: 'var(--negative)', fontSize: 13 }}>
          近 90 天内已累计爽约 {noShowCount} 次（上限 {maxNoShow} 次），自助报名暂时受限，请联系管理员核实恢复。
        </div>
      ) : null}

      <KpiStrip>
        <Kpi label="累计参与时长" value={fmtHours(totalHours)} unit="时" />
        <Kpi label="报名活动" value={registrations.length} />
        <Kpi label="已通过" value={registrations.filter((r) => r.status === 'approved').length} />
        <Kpi
          label="近90天爽约"
          value={noShowCount}
          caption={maxNoShow > 0 ? `信用上限 ${maxNoShow} 次（无押金信用管控）` : '未限制'}
        />
      </KpiStrip>

      {!own ? (
        <div className="panel" style={{ marginTop: 16, padding: 16, fontSize: 13, color: 'var(--muted)' }}>
          你还没有参与者档案。<Link href="/portal/events" style={{ color: 'var(--accent)' }}>去报名一个活动</Link>即可自动建立。
        </div>
      ) : null}

      <Suspense fallback={<div className="empty">加载报名、提醒与实名信息…</div>}>
        <PortalMyInteractive registrations={registrations} />
      </Suspense>

      <section className="panel section" style={{ marginTop: 16, padding: 0, overflow: 'hidden' }}>
        <header style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)' }}>
          <h2 style={{ fontSize: 15, margin: 0 }}>我的参与时长</h2>
        </header>
        {hours.length === 0 ? (
          <div className="empty" style={{ margin: 16 }}>
            暂无时长记录。
          </div>
        ) : (
          <div className="table-wrap">
            <table className="t-portal-hours" aria-label="我的时长">
              <thead>
                <tr>
                  <th>日期</th>
                  <th>项目</th>
                  <th>类型</th>
                  <th className="n">时长</th>
                </tr>
              </thead>
              <tbody>
                {hours.map((h) => (
                  <tr key={h.id}>
                    <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(h.date)}</td>
                    <td>{h.title}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{h.type}</td>
                    <td className="n num" style={{ whiteSpace: 'nowrap' }}>
                      {fmtHours(h.hours)} 时
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
