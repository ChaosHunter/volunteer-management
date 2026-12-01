'use client';

import { Icon } from './Icon';

export function ExportButton({ filename, header, rows, label = '导出 CSV' }: { filename: string; header: string[]; rows: (string | number)[][]; label?: string }) {
  function exportCsv() {
    const esc = (c: string | number) => `"${String(c).replace(/"/g, '""')}"`;
    const csv = '﻿' + [header.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <button className="btn" onClick={exportCsv} disabled={rows.length === 0}>
      <Icon name="download" /> {label}
    </button>
  );
}
