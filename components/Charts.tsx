'use client';

// Hand-rolled SVG charts following app-screen rules:
// one hue per chart, straight segments, square bars, 3-5 faint gridlines, no y-axis line,
// no legend for a single series, right-rounded nothing, tabular ticks, honest empty state.
// Each chart measures its frame and draws at 1:1 so labels keep their real type size on phones.

import { useEffect, useRef, useState } from 'react';

export interface Pt {
  label: string;
  value: number;
}

const ACCENT = 'var(--chart-1)';
const GRID = 'var(--grid)';
const AXIS = 'var(--axis-ink)';
const MUTED = 'var(--chart-muted)';

function useFrameWidth(fallback = 640) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(fallback);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const next = Math.round(el.getBoundingClientRect().width);
      if (next > 0) setWidth(next);
    };
    update();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      return () => window.removeEventListener('resize', update);
    }
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return [ref, width] as const;
}

function niceMax(max: number, ticks = 4): number {
  const raw = Math.max(max, 1) / ticks;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / pow;
  const step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * pow;
  return step * ticks;
}

// show as many labels as fit; always keep the last one, but never crowd it against its neighbour
function labelIndexes(n: number, step: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i += step) out.push(i);
  const last = n - 1;
  if (out[out.length - 1] !== last) {
    if (out.length > 1 && last - out[out.length - 1] < step) out.pop();
    out.push(last);
  }
  return out;
}

export function LineChart({
  data,
  height = 200,
  label = '趋势图',
}: {
  data: Pt[];
  height?: number;
  label?: string;
}) {
  const [ref, width] = useFrameWidth();
  const padL = 34, padR = 12, padT = 12, padB = 24;
  const w = Math.max(1, width - padL - padR);
  const h = height - padT - padB;
  const max = niceMax(Math.max(1, ...data.map((d) => d.value)));
  const n = data.length;
  const x = (i: number) => padL + (n <= 1 ? w / 2 : (i / (n - 1)) * w);
  const y = (v: number) => padT + h - (v / max) * h;

  const line = data.map((d, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(d.value).toFixed(1)}`).join(' ');
  const area = n > 1 ? `${line} L ${x(n - 1).toFixed(1)} ${(padT + h).toFixed(1)} L ${x(0).toFixed(1)} ${(padT + h).toFixed(1)} Z` : '';

  const ticks = 4;
  const gridLines = Array.from({ length: ticks + 1 }, (_, i) => {
    const val = (max / ticks) * i;
    const yy = y(val);
    return { val, yy };
  });

  const maxLabelChars = Math.max(1, ...data.map((d) => d.label.length));
  const step = Math.max(Math.ceil(n / 6), 1, Math.ceil((n * (maxLabelChars * 11 + 10)) / Math.max(w, 1)));
  const labelIndexesToShow = labelIndexes(n, step);

  if (n === 0) return <EmptyChart height={height} />;

  return (
    <div ref={ref}>
      <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${label}，${n} 个数据点`} style={{ display: 'block' }}>
        {gridLines.map((g, i) => (
          <g key={i}>
            <line x1={padL} y1={g.yy} x2={width - padR} y2={g.yy} stroke={GRID} strokeWidth={1} />
            <text x={padL - 8} y={g.yy + 3.5} textAnchor="end" fontSize={11} fill={AXIS} style={{ fontVariantNumeric: 'tabular-nums' }}>
              {fmtTick(g.val)}
            </text>
          </g>
        ))}
        {area ? <path d={area} fill={ACCENT} opacity={0.07} /> : null}
        <path d={line} fill="none" stroke={ACCENT} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {n > 0 ? <circle cx={x(n - 1)} cy={y(data[n - 1].value)} r={3} fill={ACCENT} /> : null}
        {labelIndexesToShow.map((i) => (
          <text key={i} x={x(i)} y={height - 6} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'} fontSize={11} fill={AXIS}>
            {data[i].label}
          </text>
        ))}
      </svg>
    </div>
  );
}

export function BarChart({
  data,
  height = 200,
  label = '柱状图',
}: {
  data: Pt[];
  height?: number;
  label?: string;
}) {
  const [ref, width] = useFrameWidth();
  const padL = 34, padR = 12, padT = 12;
  const w = Math.max(1, width - padL - padR);
  const max = niceMax(Math.max(1, ...data.map((d) => d.value)));
  const n = data.length;
  const slot = n > 0 ? w / n : w;
  const barW = Math.max(2, Math.min(28, slot * 0.55));
  const maxLabelChars = Math.max(1, ...data.map((d) => d.label.length));
  const oneRowStep = Math.max(1, Math.ceil((n * (maxLabelChars * 11 + 10)) / Math.max(w, 1)));
  // when a single row cannot hold every category, set the labels on two rows rather than dropping half of them
  const stagger = oneRowStep > 1 && n <= 10;
  const padB = stagger ? 38 : 24;
  const h = height - padT - padB;
  const y = (v: number) => padT + h - (v / max) * h;

  const ticks = 4;
  const gridLines = Array.from({ length: ticks + 1 }, (_, i) => ({ val: (max / ticks) * i, yy: y((max / ticks) * i) }));
  const labelIndexesToShow = stagger ? data.map((_, i) => i) : labelIndexes(n, oneRowStep);

  if (n === 0) return <EmptyChart height={height} />;

  return (
    <div ref={ref}>
      <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${label}，${n} 项`} style={{ display: 'block' }}>
        {gridLines.map((g, i) => (
          <g key={i}>
            <line x1={padL} y1={g.yy} x2={width - padR} y2={g.yy} stroke={GRID} strokeWidth={1} />
            <text x={padL - 8} y={g.yy + 3.5} textAnchor="end" fontSize={11} fill={AXIS} style={{ fontVariantNumeric: 'tabular-nums' }}>
              {fmtTick(g.val)}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = padL + slot * i + slot / 2;
          const yy = y(d.value);
          const bh = padT + h - yy;
          return <rect key={i} x={cx - barW / 2} y={yy} width={barW} height={Math.max(0, bh)} fill={ACCENT} rx={0} />;
        })}
        {labelIndexesToShow.map((i) => (
          <text key={i} x={padL + slot * i + slot / 2} y={stagger ? height - 6 - (i % 2) * 13 : height - 6} textAnchor="middle" fontSize={11} fill={AXIS}>
            {data[i].label}
          </text>
        ))}
      </svg>
    </div>
  );
}

export function RingChart({ data, size = 150, label = '分布图' }: { data: Pt[]; size?: number; label?: string }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const r = size / 2 - 12;
  const cx = size / 2, cy = size / 2;
  const stroke = 12;
  const circ = 2 * Math.PI * r;
  // one hue in ascending tints; a second colour here would read as a rainbow chart
  const palette = [1, 0.68, 0.46, 0.3, 0.18];
  let acc = 0;

  if (total === 0) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <svg width={size} height={size} role="img" aria-label={label}>
          <circle cx={cx} cy={cy} r={r} fill="none" stroke={GRID} strokeWidth={stroke} />
          <text x={cx} y={cy + 4} textAnchor="middle" fontSize={13} fill={AXIS}>无数据</text>
        </svg>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
      <svg width={size} height={size} role="img" aria-label={`${label}，合计 ${total}`} style={{ flex: 'none' }}>
        <circle cx={cx} cy={cy} r={r} fill="none" stroke={GRID} strokeWidth={stroke} />
        {data.map((d, i) => {
          const frac = d.value / total;
          const dash = frac * circ;
          const offset = -acc * circ;
          acc += frac;
          return (
            <circle
              key={i}
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke={ACCENT}
              strokeOpacity={palette[i % palette.length]}
              strokeWidth={stroke}
              strokeDasharray={`${dash} ${circ - dash}`}
              strokeDashoffset={offset}
              transform={`rotate(-90 ${cx} ${cy})`}
            />
          );
        })}
        <text x={cx} y={cy - 2} textAnchor="middle" fontSize={20} fontWeight={500} fill="var(--text)" style={{ fontVariantNumeric: 'tabular-nums' }}>{total}</text>
        <text x={cx} y={cy + 14} textAnchor="middle" fontSize={10} fill={AXIS}>合计</text>
      </svg>
      <table className="num" style={{ fontSize: 12, borderCollapse: 'collapse' }}>
        <tbody>
          {data.map((d, i) => (
            <tr key={i}>
              <td style={{ padding: '3px 8px 3px 0' }}>
                <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: ACCENT, opacity: palette[i % palette.length], marginRight: 7 }} />
                {d.label}
              </td>
              <td style={{ padding: '3px 0', textAlign: 'right', color: 'var(--muted)' }}>{d.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EmptyChart({ height }: { height: number }) {
  return (
    <div className="empty" style={{ height }}>
      暂无数据
    </div>
  );
}

function fmtTick(v: number): string {
  if (v >= 1000) return `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k`;
  if (v > 0 && v < 1) return String(Math.round(v * 100) / 100);
  return String(Math.round(v * 10) / 10);
}
