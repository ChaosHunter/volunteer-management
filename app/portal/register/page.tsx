'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';

export default function PortalRegister() {
  return (
    <Suspense fallback={<div className="empty">加载中…</div>}>
      <RegisterInner />
    </Suspense>
  );
}

function RegisterInner() {
  const router = useRouter();
  const params = useSearchParams();
  const event = params.get('event') || '';
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [org, setOrg] = useState('');
  const [skills, setSkills] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/portal/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          email,
          password,
          phone: phone || null,
          city: city || null,
          org: org || null,
          skills: skills
            .split(/[，,、\s]+/)
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || '注册失败');

      if (event) {
        const sres = await fetch('/api/portal/signup-event', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ event_id: event }),
        });
        const sd = await sres.json().catch(() => ({}));
        if (!sres.ok && sd.error) {
          router.push(`/portal/events/${event}?signup_error=${encodeURIComponent(sd.error)}`);
        } else {
          router.push(`/portal/events/${event}`);
        }
      } else {
        router.push('/portal/my');
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : '注册失败');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ maxWidth: 520, margin: '0 auto' }}>
      <h1 style={{ fontSize: 24, margin: '0 0 4px' }}>注册成为参与者</h1>
      <p style={{ color: 'var(--muted)', marginTop: 4, marginBottom: 20 }}>
        填写基本信息即可加入；注册后可报名活动、开启行前提醒并在「我的空间」完成实名认证。
        {event ? ' 注册完成后将自动尝试为你报名当前扫码的活动。' : ''}
      </p>
      <form onSubmit={submit} className="form-stack panel" style={{ padding: 24 }}>
        <div className="field full">
          <label htmlFor="reg-name">姓名 *</label>
          <input id="reg-name" className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
        </div>
        <div className="field">
          <label htmlFor="reg-email">邮箱 *</label>
          <input id="reg-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        </div>
        <div className="field">
          <label htmlFor="reg-password">密码（至少 6 位）*</label>
          <input id="reg-password" className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required minLength={6} />
        </div>
        <div className="field">
          <label htmlFor="reg-phone">手机号</label>
          <input id="reg-phone" className="input" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" />
        </div>
        <div className="field">
          <label htmlFor="reg-city">城市</label>
          <input id="reg-city" className="input" value={city} onChange={(e) => setCity(e.target.value)} autoComplete="address-level2" />
        </div>
        <div className="field full">
          <label htmlFor="reg-org">所属社群/机构（可选）</label>
          <input id="reg-org" className="input" value={org} onChange={(e) => setOrg(e.target.value)} autoComplete="organization" />
        </div>
        <div className="field full">
          <label htmlFor="reg-skills">特长标签（逗号分隔，可选）</label>
          <input id="reg-skills" className="input" value={skills} onChange={(e) => setSkills(e.target.value)} placeholder="如 摄影，主持，急救" />
        </div>
        {error ? (
          <p className="form-error full" id="register-error" role="alert">
            {error}
          </p>
        ) : null}
        <button className="full btn primary" type="submit" disabled={busy} style={{ height: 40 }}>
          {busy ? '提交中…' : '立即加入'}
        </button>
      </form>
      <p className="count-note" style={{ marginTop: 12, textAlign: 'center' }}>
        已有账号？
        <a href={event ? `/login?next=${encodeURIComponent(`/portal/events/${event}`)}` : '/login'} style={{ color: 'var(--accent)' }}>
          去登录
        </a>
        {' · '}
        想发起活动？
        <Link href="/portal/organizer-apply" style={{ color: 'var(--accent)' }}>
          组织者快速入驻
        </Link>
      </p>
    </div>
  );
}
