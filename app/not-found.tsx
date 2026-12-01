import Link from 'next/link';
import { Icon } from '@/components/Icon';

export default function NotFound() {
  return (
    <main className="notfound-page">
      <div className="panel state-panel" style={{ width: 'min(480px, 100%)' }}>
        <span
          aria-hidden="true"
          style={{ width: 38, height: 38, borderRadius: 10, background: 'var(--primary)', color: 'var(--primary-ink)', display: 'grid', placeItems: 'center' }}
        >
          <Icon name="heart" size={20} />
        </span>
        <h1>页面不存在</h1>
        <p>你访问的页面可能已移动、删除，或链接有误。</p>
        <div className="actions">
          <Link href="/portal" className="btn primary">返回志愿者前台</Link>
          <Link href="/dashboard" className="btn">进入管理后台</Link>
        </div>
      </div>
    </main>
  );
}
