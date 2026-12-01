'use client';

import Link from 'next/link';

export default function PortalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="panel state-panel">
      <h2>页面加载失败</h2>
      <p>内容暂时没有加载出来，请稍后重试。</p>
      <div className="actions">
        <button className="btn primary" onClick={reset}>重试</button>
        <Link href="/portal" className="btn">返回首页</Link>
      </div>
    </div>
  );
}
