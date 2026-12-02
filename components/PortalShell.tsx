'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Icon } from './Icon';
import type { Session } from '@/lib/types';

const NAV = [
  { href: '/portal', label: '首页' },
  { href: '/portal/events', label: '活动大厅' },
  { href: '/portal/organizer-apply', label: '组织入驻' },
  { href: '/portal/my', label: '我的空间' },
];

export function PortalShell({ session, orgName = '星辰活动', children }: { session: Session | null; orgName?: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/portal');
    router.refresh();
  }

  return (
    <div className="portal">
      <a href="#portal-main" className="skip-link">跳到主要内容</a>
      <header className="portal-header">
        <div className="portal-header-inner">
          <Link href="/portal" className="portal-brand">
            <span className="portal-mark" aria-hidden="true"><Icon name="calendar" size={17} /></span>
            <span className="portal-brand-text">
              活动组织管理平台
              <span className="portal-brand-sub">{orgName} · 活动中心</span>
            </span>
          </Link>

          <nav className="portal-nav" aria-label="前台导航">
            {NAV.map((n) => {
              const active = n.href === '/portal' ? pathname === '/portal' : pathname === n.href || pathname.startsWith(n.href + '/');
              return (
                <Link key={n.href} href={n.href} className="nav-item" aria-current={active ? 'page' : undefined}>
                  {n.label}
                </Link>
              );
            })}
          </nav>

          <div className="portal-actions">
            {session ? (
              <>
                <Link href="/portal/my" className="btn">{session.name}</Link>
                <button className="btn" onClick={logout}>退出</button>
                {session.role !== 'volunteer' ? <Link href="/dashboard" className="btn primary">后台管理</Link> : null}
              </>
            ) : (
              <>
                <Link href="/login" className="btn">登录</Link>
                <Link href="/portal/register" className="btn primary"><Icon name="plus" /> 立即加入</Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="portal-main" id="portal-main" tabIndex={-1}>{children}</main>

      <footer className="portal-footer">
        活动组织管理平台 · {orgName} · 让每一次活动高效有序
        <span aria-hidden="true"> · </span>
        <a
          href="https://github.com/ChaosHunter/volunteer-management"
          target="_blank"
          rel="noreferrer noopener"
          style={{ color: 'var(--accent)' }}
        >
          GitHub 源码
        </a>
      </footer>
    </div>
  );
}
