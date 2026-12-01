'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { Announcement, AnnouncementLevel } from '@/lib/types';
import { fmtDateTime } from '@/lib/format';
import { AnnPill } from '@/components/Pill';
import { Icon } from '@/components/Icon';
import { Toast } from '@/components/Toast';
import { Panel } from '@/components/Panel';
import { useSession } from '@/components/SessionContext';

export default function AnnouncementsPage() {
  const session = useSession();
  const canDelete = session?.role === 'admin';
  const [items, setItems] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [level, setLevel] = useState<AnnouncementLevel>('info');
  const [pinned, setPinned] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try { const data = await api<{ announcements: Announcement[] }>('/api/announcements'); setItems(data.announcements); }
    catch { setError('加载失败，请稍后重试。'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  function notify(msg: string) { setToast(msg); setTimeout(() => setToast(null), 2200); }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api('/api/announcements', { method: 'POST', body: JSON.stringify({ title, body, level, pinned }) });
      notify('已发布公告'); setTitle(''); setBody(''); setPinned(false); setLevel('info'); await load();
    } catch (err) { notify(err instanceof Error ? err.message : '发布失败'); }
    finally { setSubmitting(false); }
  }

  async function togglePin(a: Announcement) {
    try { await api(`/api/announcements/${a.id}`, { method: 'PATCH', body: JSON.stringify({ pinned: !a.pinned }) }); await load(); }
    catch (e) { notify(e instanceof Error ? e.message : '操作失败'); }
  }

  async function remove(a: Announcement) {
    if (!confirm(`确定删除公告「${a.title}」？`)) return;
    try { await api(`/api/announcements/${a.id}`, { method: 'DELETE' }); notify('已删除'); await load(); }
    catch (e) { notify(e instanceof Error ? e.message : '删除失败'); }
  }

  return (
    <>
      <div className="title-row">
        <div><h1>公告</h1><div className="sub">{error ? '加载失败，请重试。' : loading ? '正在载入公告…' : `共 ${items.length} 条 · 置顶 ${items.filter((a) => a.pinned).length}`}</div></div>
      </div>

      <div className="split-2">
        <Panel title="发布公告">
          <form onSubmit={add} className="form-grid" style={{ gridTemplateColumns: '1fr' }}>
            <div className="field">
              <label htmlFor="a-title">标题 *</label>
              <input id="a-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="a-body">内容 *</label>
              <textarea id="a-body" className="input" value={body} onChange={(e) => setBody(e.target.value)} required />
            </div>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="a-level">类型</label>
                <select id="a-level" className="input" value={level} onChange={(e) => setLevel(e.target.value as AnnouncementLevel)}>
                  <option value="info">通知</option><option value="success">好消息</option><option value="warning">提醒</option>
                </select>
              </div>
              <div className="field" style={{ justifyContent: 'flex-end' }}>
                <label htmlFor="a-pin" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input id="a-pin" className="switch" type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} /> 置顶
                </label>
              </div>
            </div>
            <button type="submit" className="btn primary" disabled={submitting}>{submitting ? '发布中…' : '发布'}</button>
          </form>
        </Panel>

        <Panel title="公告列表" meta={error ? '—' : loading ? '加载中…' : `${items.length}`}>
          {error ? (
            <div className="empty">
              <span>{error}</span>
              <span className="state-actions"><button className="btn btn-sm" onClick={load}>重试</button></span>
            </div>
          ) : items.length === 0 ? (
            <div className="empty">暂无公告。</div>
          ) : (
            <div style={{ display: 'grid', gap: 10 }}>
              {items.slice(0, 4).map((a) => (
                <div key={a.id} style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 12 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    {a.pinned ? <span className="pill warn" style={{ height: 20, fontSize: 11 }}>置顶</span> : null}
                    <AnnPill level={a.level} />
                    <strong style={{ fontSize: 13, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.title}</strong>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--faint)', marginTop: 4 }}>{fmtDateTime(a.created_at)} · {a.author ?? '—'}</div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <section className="panel section">
        <div className="table-wrap">
          <table className="t-announcements t-cards" aria-label="公告列表" aria-busy={loading}>
            <thead><tr><th>标题</th><th>类型</th><th>作者</th><th>时间</th><th>置顶</th><th aria-label="操作" /></tr></thead>
            <tbody>
              {items.length === 0 ? (
                <tr><td colSpan={6}>
                  {loading ? (
                    <div className="empty">加载中…</div>
                  ) : error ? (
                    <div className="empty">
                      <span>{error}</span>
                      <span className="state-actions"><button className="btn btn-sm" onClick={load}>重试</button></span>
                    </div>
                  ) : (
                    <div className="empty">暂无公告。</div>
                  )}
                </td></tr>
              ) : (
                items.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <span style={{ fontWeight: 500 }}>{a.title}</span>
                      <span className="sub" style={{ display: 'block', fontSize: 12, color: 'var(--muted)', maxWidth: 420, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.body}</span>
                    </td>
                    <td><AnnPill level={a.level} /></td>
                    <td>{a.author ?? '—'}</td>
                    <td style={{ whiteSpace: 'nowrap', fontSize: 12 }}>{fmtDateTime(a.created_at)}</td>
                    <td><button className="btn ghost btn-sm" onClick={() => togglePin(a)} aria-label={a.pinned ? '取消置顶' : '置顶'} aria-pressed={!!a.pinned} style={{ color: a.pinned ? 'var(--accent)' : 'var(--muted)' }}><Icon name="pin" /></button></td>
                    <td className="n">{canDelete ? <button className="btn ghost btn-sm" onClick={() => remove(a)} aria-label="删除"><Icon name="trash" /></button> : null}</td>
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
