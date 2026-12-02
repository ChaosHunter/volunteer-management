'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import type { Registration } from '@/lib/types';
import { fmtDate, fmtTime, fmtDateTime, fmtHours, fmtNum } from '@/lib/format';
import { RegPill } from '@/components/Pill';
import { Avatar } from '@/components/Avatar';
import { Toast } from '@/components/Toast';

const STATUSES = [
  { value: '', label: '全部' },
  { value: 'pending', label: '待审核' },
  { value: 'approved', label: '已通过' },
  { value: 'rejected', label: '已拒绝' },
  { value: 'cancelled', label: '已取消' },
];

export default function RegistrationsPage() {
  const [regs, setRegs] = useState<Registration[]>([]);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (status) params.set('status', status);
      const data = await api<{ registrations: Registration[] }>(`/api/registrations?${params}`);
      setRegs(data.registrations);
    } catch {
      setError('加载失败，请稍后重试。');
    } finally { setLoading(false); }
  }, [status]);

  useEffect(() => { load(); }, [load]);

  function notify(msg: string) { setToast(msg); setTimeout(() => setToast(null), 2200); }

  async function act(fn: () => Promise<unknown>, msg: string) {
    try { await fn(); notify(msg); await load(); }
    catch (e) { notify(e instanceof Error ? e.message : '操作失败'); }
  }

  const pending = regs.filter((r) => r.status === 'pending').length;

  return (
    <>
      <div className="title-row">
        <div>
          <h1>报名管理</h1>
          <div className="sub">
            {error ? '加载失败，请重试。' : loading ? '正在载入报名…' : status ? `当前 ${fmtNum(regs.length)} 条报名` : `共 ${fmtNum(regs.length)} 条报名 · 待审核 ${fmtNum(pending)}`}
          </div>
        </div>
      </div>

      <div className="toolbar">
        <div className="segmented" role="group" aria-label="状态筛选">
          {STATUSES.map((s) => (
            <button key={s.value} aria-pressed={status === s.value} onClick={() => setStatus(s.value)}>{s.label}</button>
          ))}
        </div>
        <div className="spacer" />
        <span className="count-note">{error ? '—' : loading ? '加载中…' : `${regs.length} 条`}</span>
      </div>

      <section className="panel" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-wrap">
          <table className="t-registrations t-cards" aria-label="报名列表" aria-busy={loading}>
            <thead>
              <tr><th>参与者</th><th>活动</th><th>报名时间</th><th>状态</th><th>签到 / 签退</th><th className="n">时长</th><th aria-label="操作" /></tr>
            </thead>
            <tbody>
              {regs.length === 0 ? (
                <tr><td colSpan={7}>
                  {loading ? (
                    <div className="empty">加载中…</div>
                  ) : error ? (
                    <div className="empty">
                      <span>{error}</span>
                      <span className="state-actions"><button className="btn btn-sm" onClick={load}>重试</button></span>
                    </div>
                  ) : (
                    <div className="empty">暂无报名记录。</div>
                  )}
                </td></tr>
              ) : (
                regs.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/volunteers/${r.volunteer_id}`} style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'inherit' }}>
                        <Avatar name={r.volunteer_name ?? '?'} size="sm" />
                        <span><span style={{ display: 'block', fontWeight: 500 }}>{r.volunteer_name}</span><span className="sub" style={{ fontSize: 12, color: 'var(--muted)', whiteSpace: 'nowrap' }}>{r.volunteer_phone ?? r.volunteer_city ?? '—'}</span></span>
                      </Link>
                    </td>
                    <td>
                      <Link href={`/events/${r.event_id}`} style={{ fontWeight: 500 }}>{r.event_title}</Link>
                      <span className="sub" style={{ display: 'block', fontSize: 12, color: 'var(--muted)' }}>{r.event_start_at ? `${fmtDate(r.event_start_at)} ${fmtTime(r.event_start_at)}` : ''} · {r.event_location ?? '—'}</span>
                    </td>
                    <td style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{fmtDateTime(r.created_at)}</td>
                    <td><RegPill status={r.status} /></td>
                    <td style={{ fontSize: 12 }}>
                      {r.checked_in_at ? `${fmtTime(r.checked_in_at)} → ${r.checked_out_at ? fmtTime(r.checked_out_at) : '…'}` : <span style={{ color: 'var(--faint)' }}>未签到</span>}
                    </td>
                    <td className="n num">{r.hours ? <>{fmtHours(r.hours)}<small style={{ color: 'var(--muted)' }}> 时</small></> : '—'}</td>
                    <td className="n" style={{ whiteSpace: 'nowrap' }}>
                      {r.status === 'pending' ? (
                        <>
                          <button
                            className="btn ghost btn-sm"
                            onClick={async () => {
                              try {
                                const res = await api<{ auto_rejected_conflicts?: number }>(`/api/registrations/${r.id}`, {
                                  method: 'PATCH',
                                  body: JSON.stringify({ status: 'approved' }),
                                });
                                notify(
                                  res.auto_rejected_conflicts
                                    ? `已通过（并自动作废 ${res.auto_rejected_conflicts} 个冲突待审报名）`
                                    : '已通过',
                                );
                                await load();
                              } catch (err) {
                                notify(err instanceof Error ? err.message : '操作失败');
                              }
                            }}
                          >
                            通过
                          </button>
                          <button className="btn ghost btn-sm" onClick={() => act(() => api(`/api/registrations/${r.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'rejected' }) }), '已拒绝')}>拒绝</button>
                        </>
                      ) : null}
                      {r.status === 'approved' && !r.checked_in_at ? (
                        <button className="btn ghost btn-sm" onClick={() => act(() => api(`/api/registrations/${r.id}/checkin`, { method: 'POST' }), '已签到')}>签到</button>
                      ) : null}
                      {r.checked_in_at && !r.checked_out_at ? (
                        <button className="btn ghost btn-sm" onClick={() => act(() => api(`/api/registrations/${r.id}/checkout`, { method: 'POST' }), '已签退')}>签退</button>
                      ) : null}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Toast message={toast} />
    </>
  );
}
