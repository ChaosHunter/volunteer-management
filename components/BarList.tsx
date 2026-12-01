// One-hue bar list: a label, a tally, and a 6px rule. Server-safe (no client hooks).

import type { Pt } from './Charts';

const ACCENT = 'var(--chart-1)';

export function BarList({ data, max, format }: { data: Pt[]; max?: number; format?: (v: number) => string }) {
  const m = max ?? Math.max(1, ...data.map((d) => d.value));
  if (data.length === 0) return <div className="empty">暂无数据</div>;
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {data.map((d, i) => (
        <div key={i}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 5 }}>
            <span style={{ color: 'var(--text)' }}>{d.label}</span>
            <span className="num" style={{ color: 'var(--muted)' }}>{format ? format(d.value) : d.value}</span>
          </div>
          <div aria-hidden="true" style={{ height: 6, background: 'var(--raised)', borderRadius: 2, overflow: 'hidden' }}>
            <div style={{ width: `${Math.min(100, (d.value / m) * 100)}%`, height: '100%', background: ACCENT, borderRadius: 2 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

