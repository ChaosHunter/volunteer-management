import type { ReactNode } from 'react';

export function KpiStrip({ children }: { children: ReactNode }) {
  return <div className="kpis kpi-row">{children}</div>;
}

export function Kpi({
  label,
  value,
  unit,
  caption,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  caption?: ReactNode;
}) {
  return (
    <div className="kpi">
      <div className="kpi-label">{label}</div>
      <div className="kpi-value num">
        {value}
        {unit ? <small>{unit}</small> : null}
      </div>
      {caption ? <div className="delta">{caption}</div> : null}
    </div>
  );
}
