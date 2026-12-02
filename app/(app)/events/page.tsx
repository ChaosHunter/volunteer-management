'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import type { VEvent } from '@/lib/types';
import { fmtDate, fmtTime, fmtNum } from '@/lib/format';
import { formatMoneyYuan } from '@/lib/event-utils';
import { EventPill } from '@/components/Pill';
import { Icon } from '@/components/Icon';
import { EventForm } from '@/components/EventForm';
import { Dialog } from '@/components/Dialog';
import { Toast } from '@/components/Toast';

const STATUSES = [
  { value: '', label: '全部状态' },
  { value: 'pending_review', label: '待审核' },
  { value: 'open', label: '报名中' },
  { value: 'ongoing', label: '进行中' },
  { value: 'draft', label: '草稿' },
  { value: 'finished', label: '已结束' },
  { value: 'rejected', label: '已驳回' },
  { value: 'cancelled', label: '已取消' },
];

const SORTS = [
  { value: 'newest', label: '最新发布（置顶）' },
  { value: 'updated', label: '最近更新' },
  { value: 'start_asc', label: '即将开始' },
  { value: 'occupied_desc', label: '报名人数最多' },
  { value: 'pending_review', label: '待审核优先' },
];

export default function EventsPage() {
  const [events, setEvents] = useState<VEvent[]>([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('newest');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<VEvent | null>(null);
  const [creating, setCreating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (status) params.set('status', status);
      if (sort) params.set('sort', sort);
      const data = await api<{ events: VEvent[] }>(`/api/events?${params}`);
      setEvents(data.events);
    } catch {
      setError('加载失败，请稍后重试。');
    } finally {
      setLoading(false);
    }
  }, [q, status, sort]);

  useEffect(() => {
    const t = setTimeout(load, 150);
    return () => clearTimeout(t);
  }, [load]);

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2400);
  }

  async function save(data: Record<string, unknown>) {
    setSubmitting(true);
    try {
      if (editing) {
        await api(`/api/events/${editing.id}`, { method: 'PATCH', body: JSON.stringify(data) });
        notify('已保存');
      } else {
        const res = await api<{ id: string; status: string }>('/api/events', {
          method: 'POST',
          body: JSON.stringify(data),
        });
        notify(res.status === 'pending_review' ? '已提交平台审核' : '已发布活动');
      }
      setEditing(null);
      setCreating(false);
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : '保存失败');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <div className="title-row">
        <div>
          <h1>活动管理</h1>
          <div className="sub">
            {error
              ? '加载失败，请重试。'
              : loading
                ? '正在载入活动…'
                : status
                  ? `当前 ${fmtNum(events.length)} 场`
                  : `共 ${fmtNum(events.length)} 场 · 可报名 ${events.filter((e) => e.status === 'open' || e.status === 'ongoing').length} · 待审 ${events.filter((e) => e.status === 'pending_review').length}`}
          </div>
        </div>
        <div className="actions">
          <button className="btn primary" onClick={() => setCreating(true)}>
            <Icon name="plus" /> 发起活动
          </button>
        </div>
      </div>

      <div className="toolbar">
        <div className="search">
          <Icon name="search" />
          <input
            className="input"
            type="search"
            placeholder="搜索活动名称、地点"
            aria-label="搜索活动名称、地点、城市、分类"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="按状态筛选" style={{ width: 130 }}>
          {STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        <select className="input" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="排序方式" style={{ width: 155 }}>
          {SORTS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        <div className="spacer" />
        <span className="count-note">{error ? '—' : loading ? '加载中…' : `${events.length} 条`}</span>
      </div>

      <section className="panel" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-wrap">
          <table className="t-events t-cards" aria-label="活动列表" aria-busy={loading}>
            <thead>
              <tr>
                <th>活动</th>
                <th>补贴参考</th>
                <th>时间</th>
                <th>签到配置</th>
                <th>状态</th>
                <th className="n">已报名 / 名额</th>
                <th className="n">已签到</th>
                <th aria-label="操作" />
              </tr>
            </thead>
            <tbody>
              {events.length === 0 ? (
                <tr>
                  <td colSpan={8}>
                    {loading ? (
                      <div className="empty">加载中…</div>
                    ) : error ? (
                      <div className="empty">
                        <span>{error}</span>
                        <span className="state-actions">
                          <button className="btn btn-sm" onClick={load}>
                            重试
                          </button>
                        </span>
                      </div>
                    ) : (
                      <div className="empty">没有符合条件的活动。</div>
                    )}
                  </td>
                </tr>
              ) : (
                events.map((e) => {
                  const occupied = e.occupied_count ?? e.approved_count ?? 0;
                  const cap = e.capacity ?? 0;
                  const allowanceLabel =
                    e.allowance_type === 'fixed'
                      ? `${formatMoneyYuan(e.allowance_amount)}/次`
                      : e.allowance_type === 'hourly'
                        ? `${formatMoneyYuan(e.allowance_amount)}/时`
                        : '无补贴';
                  return (
                    <tr key={e.id}>
                      <td>
                        <Link href={`/events/${e.id}`} style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'inherit' }}>
                          <span aria-hidden="true" style={{ width: 4, height: 30, borderRadius: 2, background: 'var(--accent)', flex: 'none' }} />
                          <span style={{ minWidth: 0 }}>
                            <span style={{ display: 'block', fontWeight: 500 }}>{e.title}</span>
                            <span className="sub" style={{ maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'block' }}>
                              {e.category} · {e.location ?? e.city ?? '待定'}
                            </span>
                          </span>
                        </Link>
                      </td>
                      <td style={{ whiteSpace: 'nowrap', fontSize: 12 }}>
                        <span style={{ fontWeight: 500 }}>{allowanceLabel}</span>
                        {e.allowance_budget > 0 ? (
                          <span className="sub" style={{ display: 'block', color: 'var(--muted)' }}>
                            参考总额 {formatMoneyYuan(e.allowance_budget)}
                          </span>
                        ) : null}
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {fmtDate(e.start_at)}
                        <span className="sub" style={{ display: 'block', fontSize: 12, color: 'var(--muted)' }}>
                          {fmtTime(e.start_at)}–{fmtTime(e.end_at)}
                        </span>
                      </td>
                      <td style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
                        {e.checkin_required ? '强制签到' : '免强制'}
                        {e.geofence_enabled ? ` · 围栏 ${e.checkin_radius_m}m` : ''}
                      </td>
                      <td>
                        <EventPill status={e.status} />
                      </td>
                      <td className="n num" title="已报名人数含待审核">
                        {fmtNum(occupied)}
                        {cap ? ` / ${fmtNum(cap)}` : <small style={{ color: 'var(--muted)' }}> 不限</small>}
                      </td>
                      <td className="n num">{fmtNum(e.checked_in_count ?? 0)}</td>
                      <td className="n" style={{ whiteSpace: 'nowrap' }}>
                        <button className="btn ghost btn-sm" onClick={() => setEditing(e)} aria-label={`编辑 ${e.title}`}>
                          <Icon name="edit" />
                        </button>
                        <Link href={`/events/${e.id}`} className="btn ghost btn-sm" aria-label={`查看 ${e.title}`}>
                          <Icon name="chevronRight" />
                        </Link>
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
        <Dialog
          title={editing ? '编辑活动' : '发起活动'}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          width={760}
        >
          <EventForm
            initial={editing ?? undefined}
            submitting={submitting}
            onSubmit={save}
            onCancel={() => {
              setCreating(false);
              setEditing(null);
            }}
          />
        </Dialog>
      ) : null}

      <Toast message={toast} />
    </>
  );
}
