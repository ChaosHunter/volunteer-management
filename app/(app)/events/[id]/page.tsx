'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import type { VEvent, Registration, Volunteer } from '@/lib/types';
import { fmtDate, fmtTime, fmtDateTime, fmtHours, fmtNum } from '@/lib/format';
import { EventPill, RegPill } from '@/components/Pill';
import { Panel } from '@/components/Panel';
import { Kpi, KpiStrip } from '@/components/Kpi';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Toast } from '@/components/Toast';

export default function EventDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [event, setEvent] = useState<VEvent | null>(null);
  const [regs, setRegs] = useState<Registration[]>([]);
  const [volunteers, setVolunteers] = useState<Volunteer[]>([]);
  const [pick, setPick] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [e, r, v] = await Promise.all([
        api<{ event: VEvent }>(`/api/events/${id}`),
        api<{ registrations: Registration[] }>(`/api/registrations?event_id=${id}`),
        api<{ volunteers: Volunteer[] }>(`/api/volunteers`),
      ]);
      setEvent(e.event);
      setRegs(r.registrations);
      setVolunteers(v.volunteers);
    } catch {
      setError('活动加载失败，请稍后重试。');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  function notify(msg: string) { setToast(msg); setTimeout(() => setToast(null), 2200); }

  async function act(fn: () => Promise<unknown>, msg: string) {
    try { await fn(); notify(msg); await load(); }
    catch (e) { notify(e instanceof Error ? e.message : '操作失败'); }
  }

  if (loading) return <div className="empty" style={{ marginTop: 40 }}>加载中…</div>;
  if (error) {
    return (
      <div className="panel state-panel">
        <p>{error}</p>
        <div className="actions"><button className="btn" onClick={load}>重试</button></div>
      </div>
    );
  }
  if (!event) return <div className="empty" style={{ marginTop: 40 }}>未找到该活动。</div>;

  const approved = regs.filter((r) => r.status === 'approved').length;
  const pending = regs.filter((r) => r.status === 'pending').length;
  const checkedIn = regs.filter((r) => r.checked_in_at).length;
  const registeredIds = new Set(regs.map((r) => r.volunteer_id));
  const available = volunteers.filter((v) => !registeredIds.has(v.id) && v.status !== 'blacklisted');

  return (
    <>
      <div className="title-row">
        <div style={{ minWidth: 0 }}>
          <h1>{event.title}</h1>
          <div className="sub">
            {event.category} · {fmtDate(event.start_at)} {fmtTime(event.start_at)}–{fmtTime(event.end_at)} · {event.location ?? event.city ?? '地点待定'}
          </div>
        </div>
        <div className="actions">
          <Link href="/events" className="btn">返回</Link>
          <EventPill status={event.status} />
        </div>
      </div>

      <KpiStrip>
        <Kpi label="已报名" value={fmtNum(regs.length)} caption={`名额 ${event.capacity ? fmtNum(event.capacity) : '不限'}`} />
        <Kpi label="已通过" value={fmtNum(approved)} caption={pending ? `待审核 ${pending}` : '无待审核'} />
        <Kpi label="已签到" value={fmtNum(checkedIn)} caption={approved ? `出席率 ${Math.round((checkedIn / Math.max(approved, 1)) * 100)}%` : '—'} />
        <Kpi label="占用名额" value={event.capacity ? `${fmtNum(approved)} / ${fmtNum(event.capacity)}` : fmtNum(approved)} caption={event.capacity ? `剩余 ${Math.max(0, event.capacity - approved)}` : '不限'} />
      </KpiStrip>

      <div className="split-2" style={{ marginTop: 'var(--gap)' }}>
        <Panel title="活动说明">
          <p style={{ fontSize: 13, lineHeight: 1.7, margin: 0 }}>{event.description ?? event.summary ?? '暂无说明。'}</p>
          {event.requirements ? (
            <div style={{ marginTop: 14, padding: 12, background: 'var(--raised)', borderRadius: 8, fontSize: 12, color: 'var(--muted)' }}>
              <strong style={{ color: 'var(--text)' }}>参与要求：</strong>{event.requirements}
            </div>
          ) : null}
          <div className="count-note" style={{ marginTop: 12 }}>组织者 {event.organizer ?? '—'} · 开始 {fmtDateTime(event.start_at)}</div>
        </Panel>

        <Panel title="添加报名" meta="为志愿者报名此活动">
          <div style={{ display: 'flex', gap: 8 }}>
            <select className="input" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="选择要报名的志愿者" style={{ flex: 1 }}>
              <option value="">选择志愿者…</option>
              {available.map((v) => <option key={v.id} value={v.id}>{v.name}{v.city ? ` · ${v.city}` : ''}</option>)}
            </select>
            <button
              className="btn primary"
              disabled={!pick}
              onClick={() => act(() => api('/api/registrations', { method: 'POST', body: JSON.stringify({ event_id: id, volunteer_id: pick }) }), '已添加报名').then(() => setPick(''))}
            >
              报名
            </button>
          </div>
          <div className="count-note" style={{ marginTop: 10 }}>可添加 {available.length} 人</div>
        </Panel>
      </div>

      <Panel title="报名名单" meta={`${regs.length} 人`} className="section">
        {regs.length === 0 ? (
          <div className="empty">暂无报名。可在上方为志愿者报名。</div>
        ) : (
          <div className="table-wrap">
            <table className="t-event-regs t-cards" aria-label="报名名单">
              <thead>
                <tr><th>志愿者</th><th>状态</th><th>签到</th><th>签退</th><th className="n">时长</th><th aria-label="操作" /></tr>
              </thead>
              <tbody>
                {regs.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/volunteers/${r.volunteer_id}`} style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'inherit' }}>
                        <Avatar name={r.volunteer_name ?? '?'} size="sm" />
                        <span><span style={{ display: 'block', fontWeight: 500 }}>{r.volunteer_name}</span><span className="sub" style={{ fontSize: 12, color: 'var(--muted)' }}>{r.volunteer_city ?? '—'}</span></span>
                      </Link>
                    </td>
                    <td><RegPill status={r.status} /></td>
                    <td style={{ fontSize: 12 }}>{r.checked_in_at ? fmtTime(r.checked_in_at) : <span style={{ color: 'var(--faint)' }}>—</span>}</td>
                    <td style={{ fontSize: 12 }}>{r.checked_out_at ? fmtTime(r.checked_out_at) : <span style={{ color: 'var(--faint)' }}>—</span>}</td>
                    <td className="n num" style={{ whiteSpace: 'nowrap' }}>{r.hours ? <>{fmtHours(r.hours)}<small style={{ color: 'var(--muted)' }}> 时</small></> : '—'}</td>
                    <td className="n" style={{ whiteSpace: 'nowrap' }}>
                      {r.status === 'pending' ? (
                        <>
                          <button className="btn ghost btn-sm" onClick={() => act(() => api(`/api/registrations/${r.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'approved' }) }), '已通过')}>通过</button>
                          <button className="btn ghost btn-sm" onClick={() => act(() => api(`/api/registrations/${r.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'rejected' }) }), '已拒绝')}>拒绝</button>
                        </>
                      ) : null}
                      {r.status === 'approved' || r.checked_in_at ? (
                        !r.checked_in_at ? (
                          <button className="btn ghost btn-sm" onClick={() => act(() => api(`/api/registrations/${r.id}/checkin`, { method: 'POST' }), '已签到')}><Icon name="check" /> 签到</button>
                        ) : !r.checked_out_at ? (
                          <button className="btn ghost btn-sm" onClick={() => act(() => api(`/api/registrations/${r.id}/checkout`, { method: 'POST' }), '已签退')}><Icon name="clock" /> 签退</button>
                        ) : <span style={{ color: 'var(--positive)', fontSize: 12 }}><Icon name="checkCircle" /> 完成</span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Toast message={toast} />
    </>
  );
}
