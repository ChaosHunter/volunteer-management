'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import type { Volunteer } from '@/lib/types';
import { fmtHours, fmtNum } from '@/lib/format';
import { Avatar } from '@/components/Avatar';
import { VolunteerPill } from '@/components/Pill';
import { Icon } from '@/components/Icon';
import { VolunteerForm } from '@/components/VolunteerForm';
import { Dialog } from '@/components/Dialog';
import { Toast } from '@/components/Toast';
import { useSession } from '@/components/SessionContext';

const STATUSES = [
  { value: '', label: '全部状态' },
  { value: 'active', label: '活跃' },
  { value: 'pending', label: '待审核' },
  { value: 'inactive', label: '停用' },
  { value: 'blacklisted', label: '黑名单' },
];

export default function VolunteersPage() {
  const session = useSession();
  const canDelete = session?.role === 'admin';
  const [volunteers, setVolunteers] = useState<Volunteer[]>([]);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Volunteer | null>(null);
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
      const data = await api<{ volunteers: Volunteer[]; total: number }>(`/api/volunteers?${params}`);
      setVolunteers(data.volunteers);
      setTotal(data.total);
    } catch {
      setError('加载失败，请稍后重试。');
    } finally {
      setLoading(false);
    }
  }, [q, status]);

  useEffect(() => {
    const t = setTimeout(load, 150);
    return () => clearTimeout(t);
  }, [load]);

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2200);
  }

  async function save(data: Record<string, unknown>) {
    setSubmitting(true);
    try {
      if (editing) {
        await api(`/api/volunteers/${editing.id}`, { method: 'PATCH', body: JSON.stringify(data) });
        notify('已保存');
      } else {
        await api('/api/volunteers', { method: 'POST', body: JSON.stringify(data) });
        notify('已新增参与者');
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

  async function remove(v: Volunteer) {
    if (!confirm(`确定删除参与者「${v.name}」？此操作不可撤销。`)) return;
    try {
      await api(`/api/volunteers/${v.id}`, { method: 'DELETE' });
      notify('已删除');
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : '删除失败');
    }
  }

  return (
    <>
      <div className="title-row">
        <div>
          <h1>参与者</h1>
          <div className="sub">{error ? '加载失败，请重试。' : loading ? '正在载入参与者…' : `共 ${fmtNum(total)} 人 · 当前显示 ${fmtNum(volunteers.length)} 人`}</div>
        </div>
        <div className="actions">
          <button className="btn primary" onClick={() => setCreating(true)}>
            <Icon name="plus" /> 新增参与者
          </button>
        </div>
      </div>

      <div className="toolbar">
        <div className="search">
          <Icon name="search" />
          <input
            className="input"
            type="search"
            placeholder="搜索姓名、电话、邮箱"
            aria-label="搜索参与者姓名、电话、邮箱、城市、组织"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="按状态筛选" style={{ width: 140 }}>
          {STATUSES.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>
        <div className="spacer" />
        <span className="count-note">{error ? '—' : loading ? '加载中…' : `${volunteers.length} 条`}</span>
      </div>

      <section className="panel" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-wrap">
          <table className="t-volunteers t-cards" aria-label="参与者列表" aria-busy={loading}>
            <thead>
              <tr>
                <th>姓名</th>
                <th>角色 / 职位</th>
                <th>城市</th>
                <th>技能</th>
                <th>状态</th>
                <th className="n">活动</th>
                <th className="n">累计时长</th>
                <th aria-label="操作" />
              </tr>
            </thead>
            <tbody>
              {volunteers.length === 0 ? (
                <tr>
                  <td colSpan={8}>
                    {loading ? (
                      <div className="empty">加载中…</div>
                    ) : error ? (
                      <div className="empty">
                        <span>{error}</span>
                        <span className="state-actions"><button className="btn btn-sm" onClick={load}>重试</button></span>
                      </div>
                    ) : (
                      <div className="empty">没有符合条件的参与者。</div>
                    )}
                  </td>
                </tr>
              ) : (
                volunteers.map((v) => (
                  <tr key={v.id}>
                    <td>
                      <Link href={`/volunteers/${v.id}`} style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'inherit' }}>
                        <Avatar name={v.name} size="sm" />
                        <span style={{ minWidth: 0 }}>
                          <span style={{ display: 'block', fontWeight: 500 }}>{v.name}</span>
                          <span className="sub">{v.org ?? v.email ?? v.phone ?? '—'}</span>
                        </span>
                      </Link>
                    </td>
                    <td>{v.title ?? <span style={{ color: 'var(--faint)' }}>—</span>}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{v.city ?? <span style={{ color: 'var(--faint)' }}>—</span>}</td>
                    <td>
                      <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {(v.skills ?? []).slice(0, 3).map((s) => (
                          <span key={s} className="pill" style={{ height: 20, fontSize: 11 }}>{s}</span>
                        ))}
                        {(v.skills?.length ?? 0) > 3 ? <span className="sub">+{v.skills!.length - 3}</span> : null}
                        {(v.skills?.length ?? 0) === 0 ? <span style={{ color: 'var(--faint)' }}>—</span> : null}
                      </span>
                    </td>
                    <td><VolunteerPill status={v.status} /></td>
                    <td className="n num">{fmtNum(v.events_count ?? 0)}</td>
                    <td className="n num">{fmtHours(v.hours ?? 0)}<small style={{ color: 'var(--muted)' }}> 时</small></td>
                    <td className="n" style={{ whiteSpace: 'nowrap' }}>
                      <button className="btn ghost btn-sm" onClick={() => setEditing(v)} aria-label={`编辑 ${v.name}`}>
                        <Icon name="edit" />
                      </button>
                      {canDelete ? (
                        <button className="btn ghost btn-sm" onClick={() => remove(v)} aria-label={`删除 ${v.name}`}>
                          <Icon name="trash" />
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {creating || editing ? (
        <Dialog title={editing ? `编辑 ${editing.name}` : '新增参与者'} onClose={() => { setCreating(false); setEditing(null); }}>
          <VolunteerForm
            initial={editing ?? undefined}
            submitting={submitting}
            onSubmit={save}
            onCancel={() => { setCreating(false); setEditing(null); }}
          />
        </Dialog>
      ) : null}

      <Toast message={toast} />
    </>
  );
}
