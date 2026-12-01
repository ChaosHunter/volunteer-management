'use client';

export function Toast({ message }: { message: string | null }) {
  if (!message) return null;
  return <div className="toast" role="status" aria-live="polite" aria-atomic="true">{message}</div>;
}
