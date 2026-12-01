'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import type { VEvent } from '@/lib/types';
import { fmtDate, fmtTime, fmtNum } from '@/lib/format';
import { EventPill } from '@/components/Pill';
import { Icon } from '@/components/Icon';
import { EventForm } from '@/components/EventForm';
import { Toast } from '@/components/Toast';

const STATUSES = [
  { value: '', label: '全部状态' },
  { value: 'draft', label: '草稿' },
  { value: 'open', label: '报名中' },
  { value: 'ongoing', label: '进行中' },
  { value: 'finished', label: '已结束' },
  { value: 'cancelled', label: '已取消' },
];

export default function EventsPage() {
  const [events, setEvents] = useState<VEvent[]>([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<VEvent | null>(null);
  const [creating, setCreating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (status) params.set('status', status);
      const data = await api<{ events: VEvent[] }>(`/api/events?${params}`);
      setEvents(data.events);
    } finally {
      setLoading(false);
    }
  }, [q, status]);

  useEffect(() => {
    const t = setTimeout(load, 150);
    return () => clearTimeout(t);
  }, [load]);

  function notify(msg: string) { setToast(msg); setTimeout(() => setToast(null), 2200); }

  async function save(data: Record<string, unknown>) {
    setSubmitting(true);
    try {
      if (editing) { await api(`/api/events/${editing.id}`, { method: 'PATCH', body: JSON.stringify(data) }); notify('已保存'); }
      else { await api('/api/events', { method: 'POST', body: JSON.stringify(data) }); notify('已发起活动'); }
      setEditing(null); setCreating(false); await load();
    } catch (e) { notify(e instanceof Error ? e.message : '保存失败'); }
    finally { setSubmitting(false); }
  }

  return (
    <>
      <div className="title-row">
        <div>
          <h1>活动</h1>
          <div className="sub">共 {fmtNum(events.length)} 场 · 可报名 {events.filter((e) => e.status === 'open' || e.status === 'ongoing').length}</div>
        </div>
        <div className="actions">
          <button className="btn primary" onClick={() => setCreating(true)}><Icon name="plus" /> 发起活动</button>
        </div>
      </div>

      <div className="toolbar">
        <div className="search">
          <Icon name="search" />
          <input className="input" placeholder="搜索活动名称、地点、城市、分类" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value)} style={{ width: 140 }}>
          {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        <div className="spacer" />
        <span className="count-note">{loading ? '加载中…' : `${events.length} 条`}</span>
      </div>

      <section className="panel" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>活动</th><th>分类</th><th>时间</th><th>地点</th><th>状态</th>
                <th className="n">已报名 / 名额</th><th className="n">已签到</th><th aria-label="操作" />
              </tr>
            </thead>
            <tbody>
              {events.length === 0 ? (
                <tr><td colSpan={8}><div className="empty">{loading ? '加载中…' : '没有符合条件的活动。'}</div></td></tr>
              ) : (
                events.map((e) => {
                  const occupied = e.occupied_count ?? e.approved_count ?? 0;
                  const cap = e.capacity ?? 0;
                  return (
                    <tr key={e.id}>
                      <td>
                        <Link href={`/events/${e.id}`} style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'inherit' }}>
                          <span aria-hidden="true" style={{ width: 4, height: 30, borderRadius: 2, background: e.cover_color || 'var(--accent)', flex: 'none' }} />
                          <span style={{ minWidth: 0 }}>
                            <span style={{ display: 'block', fontWeight: 500 }}>{e.title}</span>
                            {e.summary ? <span className="sub" style={{ maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'block' }}>{e.summary}</span> : null}
                          </span>
                        </Link>
                      </td>
                      <td><span className="pill" style={{ height: 20, fontSize: 11 }}>{e.category}</span></td>
                      <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(e.start_at)}<span className="sub" style={{ display: 'block', fontSize: 12, color: 'var(--muted)' }}>{fmtTime(e.start_at)}–{fmtTime(e.end_at)}</span></td>
                      <td>{e.location ?? e.city ?? <span style={{ color: 'var(--faint)' }}>—</span>}</td>
                      <td><EventPill status={e.status} /></td>
                      <td className="n num" title="已报名人数含待审核">{fmtNum(occupied)}{cap ? ` / ${fmtNum(cap)}` : <small style={{ color: 'var(--muted)' }}> 不限</small>}</td>
                      <td className="n num">{fmtNum(e.checked_in_count ?? 0)}</td>
                      <td className="n" style={{ whiteSpace: 'nowrap' }}>
                        <button className="btn ghost btn-sm" onClick={() => setEditing(e)} aria-label={`编辑 ${e.title}`}><Icon name="edit" /></button>
                        <Link href={`/events/${e.id}`} className="btn ghost btn-sm" aria-label={`查看 ${e.title}`}><Icon name="chevronRight" /></Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {creating || editing ? (
        <div className="dialog-backdrop" onClick={() => { setCreating(false); setEditing(null); }}>
          <div className="dialog" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" style={{ width: 'min(680px,100%)' }}>
            <header>
              <h2>{editing ? `编辑活动` : '发起活动'}</h2>
              <button className="btn ghost btn-sm" onClick={() => { setCreating(false); setEditing(null); }} aria-label="关闭"><Icon name="x" /></button>
            </header>
            <EventForm initial={editing ?? undefined} submitting={submitting} onSubmit={save} onCancel={() => { setCreating(false); setEditing(null); }} />
          </div>
        </div>
      ) : null}

      <Toast message={toast} />
    </>
  );
}
