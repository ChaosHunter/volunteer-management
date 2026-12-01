import Link from 'next/link';

export default function PortalNotFound() {
  return (
    <div className="panel state-panel">
      <h2>未找到该活动</h2>
      <p>它可能已结束、被删除，或链接有误。</p>
      <div className="actions">
        <Link href="/portal/events" className="btn primary">返回活动大厅</Link>
        <Link href="/portal" className="btn">首页</Link>
      </div>
    </div>
  );
}
