// Hand-rolled SVG charts following app-screen rules:
// one hue per chart, straight segments, square bars, 3-5 faint gridlines, no y-axis line,
// no legend for a single series, right-rounded nothing, tabular ticks, honest empty state.

export interface Pt {
  label: string;
  value: number;
}

const ACCENT = 'var(--chart-1)';
const GRID = 'var(--grid)';
const AXIS = 'var(--axis-ink)';
const MUTED = 'var(--chart-muted)';

function niceMax(max: number): number {
  if (max <= 0) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(max)));
  const n = max / pow;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return step * pow;
}

export function LineChart({ data, height = 200, width = 640 }: { data: Pt[]; height?: number; width?: number }) {
  const padL = 34, padR = 12, padT = 12, padB = 24;
  const w = width - padL - padR;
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

  // x labels: show up to ~6
  const step = Math.max(1, Math.ceil(n / 6));
  const xLabels = data.map((d, i) => ({ d, i })).filter(({ i }) => i % step === 0 || i === n - 1);

  if (n === 0) return <EmptyChart height={height} />;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} role="img" aria-label="趋势图" style={{ display: 'block' }}>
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
      {xLabels.map(({ d, i }) => (
        <text key={i} x={x(i)} y={height - 6} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'} fontSize={11} fill={AXIS}>
          {d.label}
        </text>
      ))}
    </svg>
  );
}

export function BarChart({ data, height = 200, width = 640 }: { data: Pt[]; height?: number; width?: number }) {
  const padL = 34, padR = 12, padT = 12, padB = 24;
  const w = width - padL - padR;
  const h = height - padT - padB;
  const max = niceMax(Math.max(1, ...data.map((d) => d.value)));
  const n = data.length;
  const slot = n > 0 ? w / n : w;
  const barW = Math.max(2, Math.min(28, slot * 0.55));
  const y = (v: number) => padT + h - (v / max) * h;

  const ticks = 4;
  const gridLines = Array.from({ length: ticks + 1 }, (_, i) => ({ val: (max / ticks) * i, yy: y((max / ticks) * i) }));
  const step = Math.max(1, Math.ceil(n / 8));

  if (n === 0) return <EmptyChart height={height} />;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} role="img" aria-label="柱状图" style={{ display: 'block' }}>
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
        return (
          <rect key={i} x={cx - barW / 2} y={yy} width={barW} height={Math.max(0, bh)} fill={ACCENT} rx={0} />
        );
      })}
      {data.map((d, i) =>
        i % step === 0 || i === n - 1 ? (
          <text key={i} x={padL + slot * i + slot / 2} y={height - 6} textAnchor="middle" fontSize={11} fill={AXIS}>
            {d.label}
          </text>
        ) : null,
      )}
    </svg>
  );
}

export function RingChart({ data, size = 150 }: { data: Pt[]; size?: number }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const r = size / 2 - 12;
  const cx = size / 2, cy = size / 2;
  const stroke = 12;
  const circ = 2 * Math.PI * r;
  const palette = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', MUTED, 'var(--chart-mark)'];
  let acc = 0;

  if (total === 0) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <svg width={size} height={size} role="img" aria-label="分布图">
          <circle cx={cx} cy={cy} r={r} fill="none" stroke={GRID} strokeWidth={stroke} />
          <text x={cx} y={cy + 4} textAnchor="middle" fontSize={13} fill={AXIS}>无数据</text>
        </svg>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
      <svg width={size} height={size} role="img" aria-label="分布图" style={{ flex: 'none' }}>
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
              stroke={palette[i % palette.length]}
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
                <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: palette[i % palette.length], marginRight: 7 }} />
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
          <div style={{ height: 6, background: 'var(--raised)', borderRadius: 999, overflow: 'hidden' }}>
            <div style={{ width: `${Math.min(100, (d.value / m) * 100)}%`, height: '100%', background: ACCENT, borderRadius: 999 }} />
          </div>
        </div>
      ))}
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
  return String(Math.round(v * 10) / 10);
}
