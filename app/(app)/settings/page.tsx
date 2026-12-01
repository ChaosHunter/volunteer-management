'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { roleLabel } from '@/lib/roles';
import type { Session } from '@/lib/types';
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
}

export default function SettingsPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [s, setS] = useState<SettingsMap | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const loadSettings = useCallback(() => {
    setError(null);
    api<{ settings: SettingsMap }>('/api/settings')
      .then((d) => setS(d.settings))
      .catch(() => setError('设置加载失败，请稍后重试。'));
  }, []);

  useEffect(() => {
    api<{ session: Session | null }>('/api/auth/me').then((d) => setSession(d.session)).catch(() => {});
    loadSettings();
  }, [loadSettings]);

  function notify(msg: string) { setToast(msg); setTimeout(() => setToast(null), 2200); }
  function set<K extends keyof SettingsMap>(k: K, v: string) { setS((prev) => (prev ? { ...prev, [k]: v } : prev)); }

  async function save() {
    if (!s) return;
    setSaving(true);
    try { await api('/api/settings', { method: 'PUT', body: JSON.stringify(s) }); notify('已保存设置'); }
    catch (e) { notify(e instanceof Error ? e.message : '保存失败'); }
    finally { setSaving(false); }
  }

  return (
    <>
      <div className="title-row"><div><h1>设置</h1><div className="sub">组织信息、偏好与账户</div></div></div>

      {error ? (
        <div className="panel state-panel">
          <p>{error}</p>
          <div className="actions"><button className="btn" onClick={loadSettings}>重试</button></div>
        </div>
      ) : s ? (
        <form
          style={{ display: 'grid', gap: 'var(--gap)', maxWidth: 880 }}
          onSubmit={(e) => { e.preventDefault(); save(); }}
        >
          <Panel title="组织信息" meta="显示在系统与报表中">
            <div className="form-grid">
              <div className="field"><label htmlFor="s-name">组织名称</label><input id="s-name" className="input" value={s.org_name} onChange={(e) => set('org_name', e.target.value)} /></div>
              <div className="field"><label htmlFor="s-contact">联系电话</label><input id="s-contact" className="input" value={s.org_contact} onChange={(e) => set('org_contact', e.target.value)} /></div>
              <div className="field full"><label htmlFor="s-tag">标语</label><input id="s-tag" className="input" value={s.org_tagline} onChange={(e) => set('org_tagline', e.target.value)} /></div>
              <div className="field full"><label htmlFor="s-email">联系邮箱</label><input id="s-email" className="input" type="email" value={s.org_email} onChange={(e) => set('org_email', e.target.value)} /></div>
            </div>
          </Panel>

          <Panel title="志愿偏好">
            <div style={{ display: 'grid', gap: 14 }}>
              <label htmlFor="s-self" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <span><span style={{ fontWeight: 500, fontSize: 14 }}>允许自助报名</span><span className="sub" style={{ display: 'block', fontSize: 12, color: 'var(--muted)' }}>志愿者可自行报名活动，组织者审核后生效。</span></span>
                <input id="s-self" className="switch" type="checkbox" checked={s.allow_self_register === 'true'} onChange={(e) => set('allow_self_register', e.target.checked ? 'true' : 'false')} />
              </label>
              <div className="field" style={{ maxWidth: 240 }}>
                <label htmlFor="s-round">时长取整（小时）</label>
                <select id="s-round" className="input" value={s.hours_round} onChange={(e) => set('hours_round', e.target.value)}>
                  <option value="0.5">0.5</option><option value="0.25">0.25</option><option value="1">1</option>
                </select>
              </div>
            </div>
          </Panel>

          <Panel title="账户">
            {session ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <Avatar name={session.name} size="lg" />
                <div><div style={{ fontWeight: 600 }}>{session.name}</div><div style={{ fontSize: 12, color: 'var(--muted)' }}>{session.email} · {roleLabel(session.role)}</div></div>
              </div>
            ) : <div className="empty">未登录。</div>}
          </Panel>

          <Panel title="关于本系统">
            <p style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.7, margin: 0 }}>
              志愿者管理系统 · 单体全栈（Next.js + TypeScript + SQLite）。数据保存在本地数据库文件，无第三方遥测。
              登录采用 scrypt 密码哈希 + 签名 Cookie；当前为演示级鉴权，生产部署前请接入正式身份提供商、启用 HTTPS 并配置 <span className="mono">VMS_SECRET</span>。
              页面样例数据可在设置中替换为真实数据。
            </p>
          </Panel>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button className="btn primary" type="submit" disabled={saving}>{saving ? '保存中…' : '保存设置'}</button>
          </div>
        </form>
      ) : <div className="empty">加载中…</div>}

      <Toast message={toast} />
    </>
  );
}
