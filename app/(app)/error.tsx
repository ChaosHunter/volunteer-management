'use client';

import Link from 'next/link';

export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="state-panel">
      <h2>页面加载失败</h2>
      <p>数据读取遇到问题，请稍后重试。若持续出现，请联系管理员。</p>
      <div className="actions">
        <button className="btn primary" onClick={reset}>重试</button>
        <Link href="/dashboard" className="btn">返回工作台</Link>
      </div>
    </div>
  );
}
