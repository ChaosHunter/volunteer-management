'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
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
  { href: '/volunteers', label: '参与者', icon: 'users' },
  { href: '/events', label: '活动管理', icon: 'calendar' },
  { href: '/organizations', label: '组织审核', icon: 'shield', countKey: 'orgs_pending_review' },
  { href: '/registrations', label: '报名管理', icon: 'checkCircle', countKey: 'registrations_pending' },
  { href: '/hours', label: '时长记录', icon: 'clock' },
  { href: '/announcements', label: '公告', icon: 'bell' },
  { href: '/reports', label: '报表', icon: 'chart' },
  { href: '/settings', label: '设置', icon: 'settings' },
];

export function Shell({ session, orgName = '星辰活动', children }: { session: Session; orgName?: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const closeRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        return;
      }
      if (e.key !== 'Tab' || !sidebarRef.current) return;
      const items = Array.from(
        sidebarRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetWidth > 0 || el.offsetHeight > 0);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    const bodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = bodyOverflow;
      menuRef.current?.focus();
    };
  }, [open]);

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
      <a href="#main-content" className="skip-link">跳到主要内容</a>
      <aside ref={sidebarRef} id="app-sidebar" className={`vms-sidebar${open ? ' open' : ''}`} aria-label="主导航">
        <div className="sidebar-top">
          <Link href="/dashboard" className="brand" onClick={() => setOpen(false)}>
            <span className="brand-mark" aria-hidden="true">
              <Icon name="calendar" size={17} />
            </span>
            <span>
              <span className="brand-name">活动管理系统</span>
              <span className="brand-sub" style={{ display: 'block' }}>{orgName}</span>
            </span>
          </Link>
          <button
            ref={closeRef}
            className="btn ghost btn-sm sidebar-close"
            onClick={() => setOpen(false)}
            aria-label="关闭导航"
          >
            <Icon name="x" />
          </button>
        </div>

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
          <a
            href="https://github.com/ChaosHunter/volunteer-management"
            target="_blank"
            rel="noreferrer noopener"
            style={{ display: 'block', padding: '0 8px 8px', fontSize: 11, color: 'var(--faint)' }}
          >
            源码 · GitHub
          </a>
        </div>
      </aside>

      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <div
          className="vms-menu-toggle"
          style={{ padding: 12, background: 'var(--ground)', alignItems: 'center', gap: 10 }}
        >
          <button
            ref={menuRef}
            className="btn"
            onClick={() => setOpen(true)}
            aria-label="打开导航"
            aria-expanded={open}
            aria-controls="app-sidebar"
            style={{ width: 40, padding: 0 }}
          >
            <Icon name="menu" />
          </button>
          <span style={{ fontWeight: 600 }}>活动管理系统</span>
        </div>
        {open ? <div aria-hidden="true" onClick={() => setOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 15 }} /> : null}
        <main className="vms-sheet" id="main-content" tabIndex={-1}>
          <SessionProvider session={session}>{children}</SessionProvider>
        </main>
      </div>
    </div>
  );
}
