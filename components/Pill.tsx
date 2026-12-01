import type { AnnouncementLevel, EventStatus, RegStatus, VolunteerStatus } from '@/lib/types';

type Tone = 'pos' | 'neg' | 'warn' | 'neutral';

const VOLUNTEER: Record<VolunteerStatus, { label: string; tone: Tone }> = {
  active: { label: '活跃', tone: 'pos' },
  pending: { label: '待审核', tone: 'warn' },
  inactive: { label: '停用', tone: 'neutral' },
  blacklisted: { label: '黑名单', tone: 'neg' },
};
const EVENT: Record<EventStatus, { label: string; tone: Tone }> = {
  draft: { label: '草稿', tone: 'neutral' },
  open: { label: '报名中', tone: 'pos' },
  ongoing: { label: '进行中', tone: 'warn' },
  finished: { label: '已结束', tone: 'neutral' },
  cancelled: { label: '已取消', tone: 'neg' },
};
const REG: Record<RegStatus, { label: string; tone: Tone }> = {
  pending: { label: '待审核', tone: 'warn' },
  approved: { label: '已通过', tone: 'pos' },
  rejected: { label: '已拒绝', tone: 'neg' },
  cancelled: { label: '已取消', tone: 'neutral' },
};
const ANN: Record<AnnouncementLevel, { label: string; tone: Tone }> = {
  info: { label: '通知', tone: 'neutral' },
  success: { label: '好消息', tone: 'pos' },
  warning: { label: '提醒', tone: 'warn' },
};

export function Pill({ tone = 'neutral', children }: { tone?: Tone; children: React.ReactNode }) {
  const cls = tone === 'pos' ? 'pill pos' : tone === 'neg' ? 'pill neg' : tone === 'warn' ? 'pill warn' : 'pill';
  return <span className={cls}>{children}</span>;
}

export function VolunteerPill({ status }: { status: VolunteerStatus }) {
  const m = VOLUNTEER[status] ?? VOLUNTEER.active;
  return <Pill tone={m.tone}>{m.label}</Pill>;
}
export function EventPill({ status }: { status: EventStatus }) {
  const m = EVENT[status] ?? EVENT.open;
  return <Pill tone={m.tone}>{m.label}</Pill>;
}
export function RegPill({ status }: { status: RegStatus }) {
  const m = REG[status] ?? REG.pending;
  return <Pill tone={m.tone}>{m.label}</Pill>;
}
export function AnnPill({ level }: { level: AnnouncementLevel }) {
  const m = ANN[level] ?? ANN.info;
  return <Pill tone={m.tone}>{m.label}</Pill>;
}
