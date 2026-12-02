import type Database from 'better-sqlite3';

export function getSetting(db: Database.Database, key: string, fallback = ''): string {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
  return row?.value ?? fallback;
}

export function getIntSetting(db: Database.Database, key: string, fallback: number, min: number, max: number): number {
  const raw = Number(getSetting(db, key, String(fallback)));
  if (!Number.isFinite(raw)) return fallback;
  return Math.max(min, Math.min(max, Math.round(raw)));
}

export function getBoolSetting(db: Database.Database, key: string, fallback: boolean): boolean {
  const val = getSetting(db, key, fallback ? 'true' : 'false');
  return val === 'true';
}

export function getOrgName(db: Database.Database): string {
  return getSetting(db, 'org_name', '星辰活动') || '星辰活动';
}

export function getHoursRound(db: Database.Database): number {
  const value = Number(getSetting(db, 'hours_round', '0.5'));
  return [0.25, 0.5, 1].includes(value) ? value : 0.5;
}
