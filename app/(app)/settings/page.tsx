'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { roleLabel } from '@/lib/roles';
import { fmtDateTime } from '@/lib/format';
import type { AuditLog, EventCategory, Session } from '@/lib/types';
import { Panel } from '@/components/Panel';
import { Avatar } from '@/components/Avatar';
import { Toast } from '@/components/Toast';

interface SettingsMap {
  org_name: string;
  org_tagline: string;
  org_contact: string;
  org_email: string;
  allow_self_register: string;
  hours_round: string;
  fiscal_year_start: string;
  conflict_buffer_minutes: string;
  max_overlapping_pending: string;
  event_require_review: string;
  require_active_volunteer_for_signup: string;
  require_kyc_for_signup: string;
  max_no_show_90d: string;
  checkin_max_accuracy_m: string;
  max_event_capacity: string;
  max_org_total_capacity: string;
  max_orgs_per_user: string;
  max_orgs_per_profile: string;
  org_auto_approve: string;
}

export default function SettingsPage() {
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [s, setS] = useState<SettingsMap | null>(null);
  const [categories, setCategories] = useState<EventCategory[]>([]);
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState('#1b6c80');
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const loadSettings = useCallback(() => {
    setError(null);
    api<{ settings: SettingsMap }>('/api/settings')
      .then((d) => setS(d.settings))
      .catch(() => setError('设置加载失败，请稍后重试。'));
    api<{ categories: EventCategory[] }>('/api/categories?all=1')
      .then((d) => setCategories(d.categories))
      .catch(() => {});
    api<{ logs: AuditLog[] }>('/api/audit-logs?limit=25')
      .then((d) => setLogs(d.logs))
      .catch(() => {});
  }, []);

  useEffect(() => {
    api<{ session: Session | null }>('/api/auth/me')
      .then((d) => setSession(d.session))
      .catch(() => {});
    loadSettings();
  }, [loadSettings]);

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2200);
  }
  function set<K extends keyof SettingsMap>(k: K, v: string) {
    setS((prev) => (prev ? { ...prev, [k]: v } : prev));
  }

  const isAdmin = session?.role === 'admin';

  async function save() {
    if (!s || !isAdmin) return;
    setSaving(true);
    try {
      await api('/api/settings', { method: 'PUT', body: JSON.stringify(s) });
      notify('已保存设置');
      router.refresh();
      loadSettings();
    } catch (e) {
      notify(e instanceof Error ? e.message : '保存失败');
    } finally {
      setSaving(false);
    }
  }

  async function addCategory() {
    if (!newCatName.trim()) return;
    try {
      await api('/api/categories', {
        method: 'POST',
        body: JSON.stringify({ name: newCatName.trim(), color: newCatColor }),
      });
      setNewCatName('');
      notify('已新增活动分类');
      loadSettings();
    } catch (e) {
      notify(e instanceof Error ? e.message : '新增失败');
    }
  }

  return (
    <>
      <div className="title-row">
        <div>
          <h1>全站设置与分类管理</h1>
          <div className="sub">平台信息、活动规模上限、组织入驻/实名规则、预置活动分类与审计日志</div>
        </div>
      </div>

      {error ? (
        <div className="panel state-panel">
          <p>{error}</p>
          <div className="actions">
            <button className="btn" onClick={loadSettings}>
              重试
            </button>
          </div>
        </div>
      ) : s ? (
        <div style={{ display: 'grid', gap: 'var(--gap)', maxWidth: 920 }}>
          {!isAdmin ? (
            <div className="count-note">当前账号为组织者，仅可只读查看平台级规则；如需调整请联系系统管理员。</div>
          ) : null}

          <form
            style={{ display: 'grid', gap: 'var(--gap)' }}
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <Panel title="平台信息" meta="显示在后台、前台导航与报表中">
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="s-name">平台名称</label>
                  <input id="s-name" className="input" disabled={!isAdmin} value={s.org_name} onChange={(e) => set('org_name', e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="s-contact">联系电话</label>
                  <input id="s-contact" className="input" disabled={!isAdmin} value={s.org_contact} onChange={(e) => set('org_contact', e.target.value)} />
                </div>
                <div className="field full">
                  <label htmlFor="s-tag">标语</label>
                  <input id="s-tag" className="input" disabled={!isAdmin} value={s.org_tagline} onChange={(e) => set('org_tagline', e.target.value)} />
                </div>
                <div className="field full">
                  <label htmlFor="s-email">联系邮箱</label>
                  <input id="s-email" className="input" type="email" disabled={!isAdmin} value={s.org_email} onChange={(e) => set('org_email', e.target.value)} />
                </div>
              </div>
            </Panel>

            <Panel title="全站规模上限、防冲突与实名准入控制" meta="平台零账户零归集，含单场及组织总人数上限">
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="s-ev-cap">单个活动参与者上限（0 为不限）</label>
                  <input id="s-ev-cap" className="input" type="number" min={0} max={100000} disabled={!isAdmin} value={s.max_event_capacity} onChange={(e) => set('max_event_capacity', e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="s-org-cap">单个组织全部在办活动总人数上限（0 为不限）</label>
                  <input id="s-org-cap" className="input" type="number" min={0} max={500000} disabled={!isAdmin} value={s.max_org_total_capacity} onChange={(e) => set('max_org_total_capacity', e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="s-org-u">每个实名认证用户最多可建组织数</label>
                  <input id="s-org-u" className="input" type="number" min={1} max={10} disabled={!isAdmin} value={s.max_orgs_per_user} onChange={(e) => set('max_orgs_per_user', e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="s-org-p">每套组织资料最多可建组织数</label>
                  <input id="s-org-p" className="input" type="number" min={1} max={10} disabled={!isAdmin} value={s.max_orgs_per_profile} onChange={(e) => set('max_orgs_per_profile', e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="s-buf">连续活动时间冲突缓冲（分钟）</label>
                  <input id="s-buf" className="input" type="number" min={0} max={240} disabled={!isAdmin} value={s.conflict_buffer_minutes} onChange={(e) => set('conflict_buffer_minutes', e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="s-pend">同时段最大待审核报名数</label>
                  <input id="s-pend" className="input" type="number" min={1} max={10} disabled={!isAdmin} value={s.max_overlapping_pending} onChange={(e) => set('max_overlapping_pending', e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="s-noshow">近 90 天累计爽约限制次数（0 为不限）</label>
                  <input id="s-noshow" className="input" type="number" min={0} max={20} disabled={!isAdmin} value={s.max_no_show_90d} onChange={(e) => set('max_no_show_90d', e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="s-acc">定位防伪最大允许误差（米）</label>
                  <input id="s-acc" className="input" type="number" min={50} max={5000} disabled={!isAdmin} value={s.checkin_max_accuracy_m} onChange={(e) => set('checkin_max_accuracy_m', e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="s-round">签退时长取整步长（小时）</label>
                  <select id="s-round" className="input" disabled={!isAdmin} value={s.hours_round} onChange={(e) => set('hours_round', e.target.value)}>
                    <option value="0.25">0.25 小时</option>
                    <option value="0.5">0.5 小时</option>
                    <option value="1">1 小时</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gap: 12, marginTop: 16 }}>
                <label htmlFor="s-self" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <span>
                    <span style={{ fontWeight: 500, fontSize: 14 }}>允许自助报名</span>
                    <span className="sub" style={{ display: 'block', fontSize: 12, color: 'var(--muted)' }}>
                      参与者可自行报名活动，组织者审核后生效。
                    </span>
                  </span>
                  <input id="s-self" className="switch" type="checkbox" disabled={!isAdmin} checked={s.allow_self_register === 'true'} onChange={(e) => set('allow_self_register', e.target.checked ? 'true' : 'false')} />
                </label>

                <label htmlFor="s-kyc" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <span>
                    <span style={{ fontWeight: 500, fontSize: 14 }}>全站强制参与者实名认证后报名</span>
                    <span className="sub" style={{ display: 'block', fontSize: 12, color: 'var(--muted)' }}>
                      开启后，所有活动均需参与者先完成实名与人脸核验才可报名（未开启时也可按单场活动单独设置）。
                    </span>
                  </span>
                  <input id="s-kyc" className="switch" type="checkbox" disabled={!isAdmin} checked={s.require_kyc_for_signup === 'true'} onChange={(e) => set('require_kyc_for_signup', e.target.checked ? 'true' : 'false')} />
                </label>

                <label htmlFor="s-org-auto" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <span>
                    <span style={{ fontWeight: 500, fontSize: 14 }}>组织入驻自动化初审通过后自动批准</span>
                    <span className="sub" style={{ display: 'block', fontSize: 12, color: 'var(--muted)' }}>
                      开启后，当组织资料合规且申请人已完成实名与人脸核验时自动通过入驻；关闭时仍需管理员人工审批。
                    </span>
                  </span>
                  <input id="s-org-auto" className="switch" type="checkbox" disabled={!isAdmin} checked={s.org_auto_approve === 'true'} onChange={(e) => set('org_auto_approve', e.target.checked ? 'true' : 'false')} />
                </label>

                <label htmlFor="s-rev" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <span>
                    <span style={{ fontWeight: 500, fontSize: 14 }}>组织者发布活动需平台审核</span>
                    <span className="sub" style={{ display: 'block', fontSize: 12, color: 'var(--muted)' }}>
                      开启后，组织者发布的活动先进入「待审核」状态，需管理员审核通过才可开放报名。
                    </span>
                  </span>
                  <input id="s-rev" className="switch" type="checkbox" disabled={!isAdmin} checked={s.event_require_review === 'true'} onChange={(e) => set('event_require_review', e.target.checked ? 'true' : 'false')} />
                </label>

                <label htmlFor="s-act" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <span>
                    <span style={{ fontWeight: 500, fontSize: 14 }}>需参与者档案审核通过才可自助报名</span>
                    <span className="sub" style={{ display: 'block', fontSize: 12, color: 'var(--muted)' }}>
                      开启后，待审核（pending）状态的成员档案暂不可自助报名活动。
                    </span>
                  </span>
                  <input id="s-act" className="switch" type="checkbox" disabled={!isAdmin} checked={s.require_active_volunteer_for_signup === 'true'} onChange={(e) => set('require_active_volunteer_for_signup', e.target.checked ? 'true' : 'false')} />
                </label>
              </div>
            </Panel>

            {isAdmin ? (
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button className="btn primary" type="submit" disabled={saving}>
                  {saving ? '保存中…' : '保存全站设置'}
                </button>
              </div>
            ) : null}
          </form>

          <Panel title="预置活动分类管理" meta="管理员可自由维护全站可选的活动分类">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
              {categories.map((c) => (
                <div key={c.id} className="panel" style={{ padding: '6px 10px', display: 'flex', alignItems: 'center', gap: 8, opacity: c.active ? 1 : 0.5 }}>
                  <span style={{ width: 10, height: 10, borderRadius: '50%', background: c.color }} />
                  <span style={{ fontSize: 13, fontWeight: 500 }}>{c.name}</span>
                  {isAdmin ? (
                    <>
                      <button
                        type="button"
                        className="btn ghost btn-sm"
                        onClick={async () => {
                          await api(`/api/categories/${c.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ active: !c.active }),
                          });
                          loadSettings();
                        }}
                      >
                        {c.active ? '停用' : '启用'}
                      </button>
                      <button
                        type="button"
                        className="btn ghost btn-sm"
                        onClick={async () => {
                          await api(`/api/categories/${c.id}`, { method: 'DELETE' });
                          notify('已删除分类');
                          loadSettings();
                        }}
                      >
                        删除
                      </button>
                    </>
                  ) : null}
                </div>
              ))}
            </div>
            {isAdmin ? (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  className="input"
                  style={{ width: 180 }}
                  placeholder="新分类名称（如 读书会）"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                />
                <input
                  type="color"
                  value={newCatColor}
                  onChange={(e) => setNewCatColor(e.target.value)}
                  aria-label="分类颜色"
                  style={{ width: 42, height: 32, padding: 2, border: '1px solid var(--border)', borderRadius: 6 }}
                />
                <button type="button" className="btn primary btn-sm" onClick={addCategory}>
                  新增分类
                </button>
              </div>
            ) : null}
          </Panel>

          <Panel title="当前登录账户">
            {session ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <Avatar name={session.name} size="lg" />
                <div>
                  <div style={{ fontWeight: 600 }}>{session.name}</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                    {session.email} · {roleLabel(session.role)}
                  </div>
                </div>
              </div>
            ) : (
              <div className="empty">未登录。</div>
            )}
          </Panel>

          <Panel title="安全审计日志" meta={`最近 ${logs.length} 条关键操作`}>
            {logs.length === 0 ? (
              <div className="empty">暂无审计记录。</div>
            ) : (
              <div className="table-wrap">
                <table className="t-cards" aria-label="安全审计日志">
                  <thead>
                    <tr>
                      <th>时间</th>
                      <th>操作人</th>
                      <th>动作</th>
                      <th>对象</th>
                      <th>原因 / 备注</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((l) => (
                      <tr key={l.id}>
                        <td style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{fmtDateTime(l.created_at)}</td>
                        <td style={{ fontSize: 12 }}>{l.actor_name ?? '系统'} ({l.actor_role ?? 'system'})</td>
                        <td className="mono" style={{ fontSize: 12 }}>{l.action}</td>
                        <td className="mono" style={{ fontSize: 12 }}>{l.target_type}:{l.target_id.slice(0, 8)}</td>
                        <td style={{ fontSize: 12, color: 'var(--muted)' }}>{l.reason ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      ) : (
        <div className="empty">加载中…</div>
      )}

      <Toast message={toast} />
    </>
  );
}
