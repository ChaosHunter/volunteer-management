import type { ReactNode } from 'react';

export function Panel({
  title,
  action,
  meta,
  children,
  className,
}: {
  title: ReactNode;
  action?: ReactNode;
  meta?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel${className ? ' ' + className : ''}`}>
      <header>
        <h2>{title}</h2>
        {meta ? <span className="meta">{meta}</span> : null}
        {action ? <div className="actions" style={{ marginLeft: 'auto' }}>{action}</div> : null}
      </header>
      {children}
    </section>
  );
}
