'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Icon, type IconName } from './Icon';
import type { Session } from '@/lib/types';
import { roleLabel } from '@/lib/roles';
import { Avatar } from './Avatar';
import { SessionProvider } from './SessionContext';

interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  countKey?: string;
}

const NAV: NavItem[] = [
  { href: '/dashboard', label: '工作台', icon: 'home' },
  { href: '/volunteers', label: '志愿者', icon: 'users' },
  { href: '/events', label: '活动', icon: 'calendar' },
  { href: '/registrations', label: '报名管理', icon: 'checkCircle', countKey: 'registrations_pending' },
  { href: '/hours', label: '时长记录', icon: 'clock' },
  { href: '/announcements', label: '公告', icon: 'bell' },
  { href: '/reports', label: '报表', icon: 'chart' },
  { href: '/settings', label: '设置', icon: 'settings' },
];

export function Shell({ session, orgName = '星辰公益', children }: { session: Session; orgName?: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [counts, setCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    let cancelled = false;
    fetch('/api/stats')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d?.stats) setCounts(d.stats);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  }

  return (
    <div className="vms-frame">
      <aside className={`vms-sidebar${open ? ' open' : ''}`} aria-label="主导航">
        <Link href="/dashboard" className="brand" onClick={() => setOpen(false)}>
          <span className="brand-mark" aria-hidden="true">
            <Icon name="heart" size={17} />
          </span>
          <span>
            <span className="brand-name">志愿者管理系统</span>
            <span className="brand-sub" style={{ display: 'block' }}>{orgName}</span>
          </span>
        </Link>

        {NAV.map((item) => {
          const active = pathname === item.href || pathname.startsWith(item.href + '/');
          const count = item.countKey ? counts[item.countKey] : 0;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="nav-item"
              aria-current={active ? 'page' : undefined}
              onClick={() => setOpen(false)}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
              {count ? <span className="nav-count">{count}</span> : null}
            </Link>
          );
        })}

        <div className="bottom">
          <div className="user-row">
            <Avatar name={session.name} size="sm" />
            <span className="who">
              <span className="name">{session.name}</span>
              <span className="role" style={{ display: 'block' }}>{roleLabel(session.role)}</span>
            </span>
            <button className="btn ghost btn-sm" onClick={logout} aria-label="退出登录" title="退出登录" style={{ marginLeft: 'auto' }}>
              <Icon name="logout" />
            </button>
          </div>
        </div>
      </aside>

      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <div
          className="vms-menu-toggle"
          style={{ padding: 12, background: 'var(--ground)', alignItems: 'center', gap: 10 }}
        >
          <button className="btn" onClick={() => setOpen(true)} aria-label="打开导航" style={{ width: 40, padding: 0 }}>
            <Icon name="menu" />
          </button>
          <span style={{ fontWeight: 600 }}>志愿者管理系统</span>
        </div>
        {open ? <div onClick={() => setOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 15 }} /> : null}
        <main className="vms-sheet">
          <SessionProvider session={session}>{children}</SessionProvider>
        </main>
      </div>
    </div>
  );
}
