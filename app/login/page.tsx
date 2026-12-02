'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Icon } from '@/components/Icon';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('admin@vms.local');
  const [password, setPassword] = useState('admin123');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '登录失败');
      const next = new URLSearchParams(window.location.search).get('next');
      const safeNext = next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/login') ? next : null;
      router.push(safeNext ?? (data.session?.role === 'volunteer' ? '/portal' : '/dashboard'));
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录失败');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main style={{ minHeight: '100svh', display: 'grid', placeItems: 'center', background: 'var(--ground)', padding: 20 }}>
      <div className="panel" style={{ width: 'min(400px, 100%)', padding: 32 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
          <span className="brand-mark" style={{ width: 38, height: 38, borderRadius: 10, background: 'var(--primary)', color: '#fff', display: 'grid', placeItems: 'center' }}>
            <Icon name="calendar" size={20} />
          </span>
          <div>
            <div style={{ fontWeight: 600, fontSize: 17 }}>活动组织管理系统</div>
            <div style={{ fontSize: 12, color: 'var(--faint)' }}>星辰活动</div>
          </div>
        </div>
        <h1 style={{ fontSize: 20, fontWeight: 600, marginBottom: 6 }}>登录</h1>
        <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 20 }}>使用账号进入活动平台或管理后台。</p>

        <form onSubmit={onSubmit} style={{ display: 'grid', gap: 14 }}>
          <div className="field">
            <label htmlFor="email">邮箱</label>
            <input id="email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required aria-invalid={!!error} aria-describedby={error ? 'login-error' : undefined} />
          </div>
          <div className="field">
            <label htmlFor="password">密码</label>
            <input id="password" className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required aria-invalid={!!error} aria-describedby={error ? 'login-error' : undefined} />
          </div>
          {error ? <p className="form-error" id="login-error" role="alert">{error}</p> : null}
          <button className="btn primary" type="submit" disabled={loading} style={{ width: '100%' }}>
            {loading ? '登录中…' : '登录'}
          </button>
        </form>

        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 14, fontSize: 12 }}>
          <Link href="/portal/register" style={{ color: 'var(--accent)' }}>注册参与者账号</Link>
          <Link href="/portal/organizer-apply" style={{ color: 'var(--accent)' }}>组织快速入驻</Link>
        </div>

        <div style={{ marginTop: 18, padding: 14, background: 'var(--raised)', borderRadius: 8, fontSize: 12, color: 'var(--muted)' }}>
          <div style={{ fontWeight: 500, color: 'var(--text)', marginBottom: 6 }}>演示账号</div>
          <div className="mono">admin@vms.local / admin123</div>
          <div className="mono">organizer@vms.local / organizer123</div>
          <div className="mono">volunteer@vms.local / volunteer123</div>
        </div>

        <div style={{ marginTop: 14, textAlign: 'center', fontSize: 12 }}>
          <a
            href="https://github.com/ChaosHunter/volunteer-management"
            target="_blank"
            rel="noreferrer noopener"
            style={{ color: 'var(--faint)' }}
          >
            GitHub 源码
          </a>
        </div>
      </div>
    </main>
  );
}
