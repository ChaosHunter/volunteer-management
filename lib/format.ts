// Formatting helpers. Numbers are tabular; Chinese labels; no emoji.

const HUE_SLOTS = [200, 150, 40, 260, 320, 20, 180, 300, 60, 240];

export function initial(name: string): string {
  const ch = name.trim().charAt(0);
  return ch ? ch.toUpperCase() : '?';
}

export function hueOf(name: string): number {
  let h = 0;
  for (const c of name) h = (h * 31 + c.codePointAt(0)!) >>> 0;
  return HUE_SLOTS[h % HUE_SLOTS.length];
}

export function avatarStyle(name: string): { background: string; color: string } {
  const hue = hueOf(name);
  return { background: `hsl(${hue} 38% 92%)`, color: `hsl(${hue} 45% 32%)` };
}

export function fmtNum(n: number | null | undefined, digits = 0): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  return n.toLocaleString('zh-CN', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function fmtHours(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  const rounded = Math.round(n * 10) / 10;
  return rounded.toLocaleString('zh-CN', { maximumFractionDigits: 1 });
}

export function fmtDate(s: string | null | undefined): string {
  if (!s) return '—';
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fmtDateTime(s: string | null | undefined): string {
  if (!s) return '—';
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  return `${fmtDate(s)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fmtTime(s: string | null | undefined): string {
  if (!s) return '—';
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function timeAgo(s: string | null | undefined): string {
  if (!s) return '—';
  const d = new Date(s).getTime();
  if (Number.isNaN(d)) return s ?? '—';
  const diff = Date.now() - d;
  const sec = Math.round(diff / 1000);
  if (sec < 60) return '刚刚';
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} 分钟前`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr} 小时前`;
  const day = Math.round(hr / 24);
  if (day < 30) return `${day} 天前`;
  const mo = Math.round(day / 30);
  if (mo < 12) return `${mo} 个月前`;
  return `${Math.round(mo / 12)} 年前`;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function monthLabel(s: string): string {
  // s: 'YYYY-MM'
  const [y, m] = s.split('-');
  return `${Number(m)}月`;
}
