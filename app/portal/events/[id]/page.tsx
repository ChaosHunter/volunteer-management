import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getDb } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { getOwnVolunteer } from '@/lib/volunteer';
import { getSetting } from '@/lib/settings';
import { fmtDate, fmtTime, fmtDateTime, fmtNum } from '@/lib/format';
import { EventPill } from '@/components/Pill';
import { SignupButton } from '@/components/SignupButton';
import type { VEvent, RegStatus } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function PortalEventDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const session = await getSession();

  const event = db
    .prepare(
      `SELECT e.*, (SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id AND r.status IN ('approved','pending')) AS occupied_count,
              (SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id AND r.status='approved') AS approved_count
       FROM events e WHERE e.id = ?`,
    )
    .get(id) as VEvent | undefined;
  if (!event || event.status === 'draft') notFound();
  const selfSignupOpen = getSetting(db, 'allow_self_register', 'true') !== 'false';

  let ownVolunteerId: string | null = null;
  let existingStatus: RegStatus | null = null;
  let registrationId: string | null = null;
  let canCancel = false;
  if (session) {
    const own = getOwnVolunteer(db, session.uid);
    ownVolunteerId = own?.id ?? null;
    if (own) {
      const reg = db
        .prepare("SELECT id, status, checked_in_at FROM registrations WHERE event_id = ? AND volunteer_id = ? AND status != 'cancelled'")
        .get(id, own.id) as { id: string; status: RegStatus; checked_in_at: string | null } | undefined;
      existingStatus = reg?.status ?? null;
      registrationId = reg?.id ?? null;
      canCancel = !!reg && !reg.checked_in_at && (reg.status === 'pending' || reg.status === 'approved');
    }
  }

  const reg = event.occupied_count ?? 0;
  const cap = event.capacity ?? 0;
  const full = cap > 0 && reg >= cap;

  return (
    <article style={{ maxWidth: 760, margin: '0 auto' }}>
      <Link href="/portal/events" style={{ fontSize: 13, color: 'var(--muted)' }}>← 活动大厅</Link>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '12px 0 8px' }}>
        <span className="pill" style={{ height: 20, fontSize: 11 }}>{event.category}</span>
        <EventPill status={event.status} />
      </div>
      <h1 style={{ fontSize: 26, margin: 0, letterSpacing: '-0.01em' }}>{event.title}</h1>

      <div className="grid-2 portal-info" style={{ gap: 12, margin: '18px 0', fontSize: 14 }}>
        <Info label="时间" value={`${fmtDate(event.start_at)} ${fmtTime(event.start_at)} – ${fmtTime(event.end_at)}`} />
        <Info label="地点" value={[event.location, event.city].filter(Boolean).join(' · ') || '待定'} />
        <Info label="名额" value={cap ? `${fmtNum(reg)} / ${fmtNum(cap)} 已报名（含待审核）` : `${fmtNum(reg)} 人报名 · 不限`} />
        <Info label="组织者" value={event.organizer ?? '—'} />
      </div>

      <div className="panel" style={{ padding: 18, marginBottom: 18 }}>
        <SignupButton
          eventId={event.id}
          authed={!!session}
          existingStatus={existingStatus}
          registrationId={registrationId}
          canCancel={canCancel}
          full={full && !existingStatus}
          eventStatus={event.status}
          selfSignupOpen={selfSignupOpen}
        />
        {full && !existingStatus && selfSignupOpen && (event.status === 'open' || event.status === 'ongoing') ? <div className="count-note" style={{ marginTop: 8 }}>名额已满，可关注后续名额。</div> : null}
        {session && !ownVolunteerId && selfSignupOpen && (event.status === 'open' || event.status === 'ongoing') ? <div className="count-note" style={{ marginTop: 8 }}>报名后将自动为你建立志愿者档案。</div> : null}
      </div>

      {event.summary ? <p style={{ lineHeight: 1.7, color: 'var(--text)' }}>{event.summary}</p> : null}
      {event.description && event.description !== event.summary ? <section style={{ marginTop: 18 }}><h2 style={{ fontSize: 16 }}>活动详情</h2><p style={{ lineHeight: 1.8, color: 'var(--muted)' }}>{event.description}</p></section> : null}
      {event.requirements && event.requirements !== '—' ? (
        <section style={{ marginTop: 18, padding: 14, background: 'var(--raised)', borderRadius: 8 }}>
          <h2 style={{ fontSize: 14, marginTop: 0 }}>参与要求</h2><p style={{ margin: 0, fontSize: 13, color: 'var(--muted)', lineHeight: 1.7 }}>{event.requirements}</p>
        </section>
      ) : null}

      <p className="count-note" style={{ marginTop: 20 }}>
        {event.status === 'finished'
          ? `活动已结束 · 开始于 ${fmtDateTime(event.start_at)}`
          : event.status === 'cancelled'
            ? '活动已取消。'
            : `开始 ${fmtDateTime(event.start_at)} · 报名后请在现场签到。`}
      </p>
    </article>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="panel" style={{ padding: 12 }}>
      <div style={{ fontSize: 11, color: 'var(--muted)' }}>{label}</div>
      <div style={{ fontWeight: 500, marginTop: 3 }} className="num">{value}</div>
    </div>
  );
}
