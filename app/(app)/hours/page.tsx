'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import type { HoursRecord, Volunteer, VEvent } from '@/lib/types';
import { fmtDate, fmtHours } from '@/lib/format';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Toast } from '@/components/Toast';
import { Panel } from '@/components/Panel';

function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function HoursPage() {
  const [records, setRecords] = useState<HoursRecord[]>([]);
  const [volunteers, setVolunteers] = useState<Volunteer[]>([]);
  const [events, setEvents] = useState<VEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // form
  const [volunteerId, setVolunteerId] = useState('');
  const [title, setTitle] = useState('');
  const [eventId, setEventId] = useState('');
  const [hours, setHours] = useState('1');
  const [date, setDate] = useState(localToday());
  const [type, setType] = useState('其他');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [h, v, e] = await Promise.all([
        api<{ records: HoursRecord[] }>('/api/hours'),
        api<{ volunteers: Volunteer[] }>('/api/volunteers'),
        api<{ events: VEvent[] }>('/api/events'),
      ]);
      setRecords(h.records);
      setVolunteers(v.volunteers);
      setEvents(e.events);
    } catch {
      setError('加载失败，请稍后重试。');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  function notify(msg: string) { setToast(msg); setTimeout(() => setToast(null), 2200); }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!volunteerId) { notify('请选择志愿者'); return; }
    if (!Number.isFinite(Number(hours)) || Number(hours) <= 0) { notify('时长必须大于 0'); return; }
    setSubmitting(true);
    try {
      await api('/api/hours', { method: 'POST', body: JSON.stringify({ volunteer_id: volunteerId, title, hours: Number(hours), date, type, event_id: eventId || null }) });
      notify('已登记时长');
      setTitle(''); setHours('1'); setEventId('');
      await load();
    } catch (err) { notify(err instanceof Error ? err.message : '登记失败'); }
    finally { setSubmitting(false); }
  }

  async function remove(id: string) {
    if (!confirm('确定删除这条时长记录？删除后累计时长会同步减少。')) return;
    try { await api(`/api/hours/${id}`, { method: 'DELETE' }); notify('已删除'); await load(); }
    catch (e) { notify(e instanceof Error ? e.message : '删除失败'); }
  }

  function pickEvent(id: string) {
    setEventId(id);
    if (id) {
      const ev = events.find((x) => x.id === id);
      if (ev) { setTitle(ev.title); setType('活动'); }
    } else {
      setType('其他');
    }
  }

  function eventTitle(r: HoursRecord): string {
    if (!r.event_id) return '—';
    return events.find((x) => x.id === r.event_id)?.title ?? '（已删除的活动）';
  }

  function exportCsv() {
    const header = ['志愿者', '项目', '关联活动', '类型', '时长(小时)', '日期'];
    const lines = records.map((r) => [r.volunteer_name ?? '', r.title, eventTitle(r), r.type, r.hours, r.date].map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','));
    const csv = '﻿' + [header.join(','), ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `志愿时长-${localToday()}.csv`; a.click();
    URL.revokeObjectURL(url);
  }

  const total = records.reduce((s, r) => s + r.hours, 0);

  return (
    <>
      <div className="title-row">
        <div>
          <h1>时长记录</h1>
          <div className="sub">{error ? '加载失败，请重试。' : loading ? '正在载入时长记录…' : `共 ${records.length} 条 · 合计 ${fmtHours(total)} 时`}</div>
        </div>
        <div className="actions">
          <button className="btn" onClick={exportCsv} disabled={records.length === 0}><Icon name="download" /> 导出 CSV</button>
        </div>
      </div>

      <div className="split-2">
        <Panel title="登记时长" meta="为志愿者补登记">
          <form onSubmit={add} className="form-grid" style={{ gridTemplateColumns: '1fr' }}>
            <div className="field">
              <label htmlFor="h-vol">志愿者 *</label>
              <select id="h-vol" className="input" value={volunteerId} onChange={(e) => setVolunteerId(e.target.value)} required>
                <option value="">选择志愿者…</option>
                {volunteers.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="h-event">关联活动（可选）</label>
              <select id="h-event" className="input" value={eventId} onChange={(e) => pickEvent(e.target.value)}>
                <option value="">不关联活动（培训 / 其他）</option>
                {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
              </select>
              <span className="hint">选了活动，会自动填入项目名称并标为“活动”；不选则可手填任意项目。</span>
            </div>
            <div className="field">
              <label htmlFor="h-title">项目名称 *</label>
              <input id="h-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="如 社区宣讲、后勤保障" required />
            </div>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="h-hours">时长（小时）*</label>
                <input id="h-hours" className="input" type="number" min={0.5} step={0.5} value={hours} onChange={(e) => setHours(e.target.value)} required />
              </div>
              <div className="field">
                <label htmlFor="h-date">日期</label>
                <input id="h-date" className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
            </div>
            <div className="field">
              <label htmlFor="h-type">类型</label>
              <select id="h-type" className="input" value={type} onChange={(e) => setType(e.target.value)}>
                <option value="活动">活动</option><option value="培训">培训</option><option value="其他">其他</option>
              </select>
            </div>
            <button type="submit" className="btn primary" disabled={submitting}>{submitting ? '保存中…' : '登记'}</button>
          </form>
        </Panel>

        <Panel title="记录" meta={error ? '—' : `最近 ${Math.min(8, records.length)} 条`}>
          {error ? (
            <div className="empty">
              <span>{error}</span>
              <span className="state-actions"><button className="btn btn-sm" onClick={load}>重试</button></span>
            </div>
          ) : records.length === 0 ? (
            <div className="empty">暂无时长记录。</div>
          ) : (
            <div className="rows">
              {records.slice(0, 8).map((r) => (
                <div key={r.id} className="row">
                  <Avatar name={r.volunteer_name ?? '?'} size="sm" />
                  <span style={{ minWidth: 0, flex: 1 }}>
                    <span style={{ display: 'block', fontWeight: 500, fontSize: 13 }}>{r.title}</span>
                    <span className="sub" style={{ fontSize: 11, color: 'var(--muted)' }}>{r.volunteer_name} · {fmtDate(r.date)} · {r.type}</span>
                  </span>
                  <span className="num" style={{ fontSize: 13 }}>{fmtHours(r.hours)}<small style={{ color: 'var(--muted)' }}> 时</small></span>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <section className="panel section" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-wrap">
          <table className="t-hours t-cards" aria-label="时长记录" aria-busy={loading}>
            <thead><tr><th>志愿者</th><th>项目</th><th>关联活动</th><th>类型</th><th>日期</th><th className="n">时长</th><th aria-label="操作" /></tr></thead>
            <tbody>
              {records.length === 0 ? (
                <tr><td colSpan={7}>
                  {loading ? (
                    <div className="empty">加载中…</div>
                  ) : error ? (
                    <div className="empty">
                      <span>{error}</span>
                      <span className="state-actions"><button className="btn btn-sm" onClick={load}>重试</button></span>
                    </div>
                  ) : (
                    <div className="empty">暂无记录。</div>
                  )}
                </td></tr>
              ) : (
                records.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/volunteers/${r.volunteer_id}`} style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'inherit' }}>
                        <Avatar name={r.volunteer_name ?? '?'} size="sm" /><span>{r.volunteer_name}</span>
                      </Link>
                    </td>
                    <td>{r.title}</td>
                    <td style={{ fontSize: 12, color: 'var(--muted)' }}>{eventTitle(r)}</td>
                    <td><span className="pill" style={{ height: 20, fontSize: 11 }}>{r.type}</span></td>
                    <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(r.date)}</td>
                    <td className="n num">{fmtHours(r.hours)}<small style={{ color: 'var(--muted)' }}> 时</small></td>
                    <td className="n"><button className="btn ghost btn-sm" onClick={() => remove(r.id)} aria-label={`删除 ${r.title} 的时长记录`}><Icon name="trash" /></button></td>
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
