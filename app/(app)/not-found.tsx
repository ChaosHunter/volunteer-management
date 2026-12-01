import Link from 'next/link';

export default function AppNotFound() {
  return (
    <div className="state-panel">
      <h2>未找到该记录</h2>
      <p>它可能已被删除，或链接有误。</p>
      <div className="actions">
        <Link href="/dashboard" className="btn primary">返回工作台</Link>
        <Link href="/volunteers" className="btn">查看志愿者</Link>
      </div>
    </div>
  );
}
