import { notFound } from 'next/navigation';
import Link from 'next/link';
import QRCode from 'qrcode';
import { getDb } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { getOwnVolunteer } from '@/lib/volunteer';
import { getBoolSetting, getSetting } from '@/lib/settings';
import { fmtDate, fmtTime, fmtDateTime, fmtNum } from '@/lib/format';
import { formatMoneyYuan, payoutMethodLabel, shapeEventRow } from '@/lib/event-utils';
import { buildMapNavigationLinks } from '@/lib/nav-links';
import { EventPill } from '@/components/Pill';
import { SignupButton } from '@/components/SignupButton';
import { MapPicker } from '@/components/MapPicker';
import type { KycStatus, VEvent, RegStatus } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function PortalEventDetail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ signup_error?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const db = getDb();
  const session = await getSession();

  const rawEvent = db
    .prepare(
      `SELECT e.*, o.name AS organization_name,
              (SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id AND r.status IN ('approved','pending')) AS occupied_count,
              (SELECT COUNT(*) FROM registrations r WHERE r.event_id=e.id AND r.status='approved') AS approved_count
       FROM events e LEFT JOIN organizations o ON o.id = e.organization_id WHERE e.id = ?`,
    )
    .get(id) as Record<string, unknown> | undefined;
  if (!rawEvent || rawEvent.status === 'draft' || rawEvent.status === 'pending_review' || rawEvent.status === 'rejected') {
    notFound();
  }
  const event = shapeEventRow(rawEvent) as unknown as VEvent;
  const selfSignupOpen = getSetting(db, 'allow_self_register', 'true') !== 'false';
  const globalRequireKyc = getBoolSetting(db, 'require_kyc_for_signup', false);

  let ownVolunteerId: string | null = null;
  let existingStatus: RegStatus | null = null;
  let registrationId: string | null = null;
  let canCancel = false;
  let boundChannels: Array<'wechat' | 'alipay'> = [];
  let userKycStatus: KycStatus = 'unverified';

  if (session) {
    const userRow = db.prepare('SELECT kyc_status FROM users WHERE id = ?').get(session.uid) as
      | { kyc_status: KycStatus }
      | undefined;
    userKycStatus = userRow?.kyc_status ?? 'unverified';

    const own = getOwnVolunteer(db, session.uid);
    ownVolunteerId = own?.id ?? null;
    if (own) {
      const reg = db
        .prepare('SELECT id, status, checked_in_at FROM registrations WHERE event_id = ? AND volunteer_id = ?')
        .get(id, own.id) as { id: string; status: RegStatus; checked_in_at: string | null } | undefined;
      existingStatus = reg?.status ?? null;
      registrationId = reg?.id ?? null;
      canCancel = !!reg && !reg.checked_in_at && (reg.status === 'pending' || reg.status === 'approved');

      const accRows = db
        .prepare('SELECT DISTINCT channel FROM volunteer_payout_accounts WHERE volunteer_id = ?')
        .all(own.id) as Array<{ channel: 'wechat' | 'alipay' }>;
      boundChannels = accRows.map((a) => a.channel);
    }
  }

  const reg = event.occupied_count ?? 0;
  const cap = event.capacity ?? 0;
  const full = cap > 0 && reg >= cap;
  const allowanceLabel =
    event.allowance_type === 'fixed'
      ? `补贴参考 ${formatMoneyYuan(event.allowance_amount)}/次`
      : event.allowance_type === 'hourly'
        ? `补贴参考 ${formatMoneyYuan(event.allowance_amount)}/小时`
        : '无额外补贴';

  const navLinks = buildMapNavigationLinks({
    lat: event.checkin_lat,
    lng: event.checkin_lng,
    location: event.location,
    city: event.city,
    title: event.title,
  });

  const shareQr = await QRCode.toDataURL(`/portal/events/${event.id}?from=qr`, { width: 140, margin: 1 });

  return (
    <article style={{ maxWidth: 780, margin: '0 auto' }}>
      <Link href="/portal/events" style={{ fontSize: 13, color: 'var(--muted)' }}>
        ← 活动大厅
      </Link>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '12px 0 8px', flexWrap: 'wrap' }}>
        <span className="pill" style={{ height: 20, fontSize: 11 }}>
          {event.category}
        </span>
        <EventPill status={event.status} />
        {event.require_kyc || globalRequireKyc ? (
          <span className="pill warn" style={{ height: 20, fontSize: 11 }}>
            需实名认证
          </span>
        ) : null}
        {event.allowance_type !== 'none' && event.allowance_amount > 0 ? (
          <span className="pill pos" style={{ height: 20, fontSize: 11 }}>
            {allowanceLabel}
          </span>
        ) : null}
      </div>
      <h1 style={{ fontSize: 26, margin: 0, letterSpacing: '-0.01em' }}>{event.title}</h1>

      {sp.signup_error ? (
        <div className="panel" style={{ marginTop: 14, padding: 12, borderColor: 'var(--negative)', color: 'var(--negative)', fontSize: 13 }}>
          自动报名未完成：{sp.signup_error}
        </div>
      ) : null}

      <div className="grid-2 portal-info" style={{ gap: 12, margin: '18px 0', fontSize: 14 }}>
        <Info label="时间" value={`${fmtDate(event.start_at)} ${fmtTime(event.start_at)} – ${fmtTime(event.end_at)}`} />
        <Info label="地点" value={[event.location, event.city].filter(Boolean).join(' · ') || '待定'} />
        <Info label="名额" value={cap ? `${fmtNum(reg)} / ${fmtNum(cap)} 已报名（含待审核）` : `${fmtNum(reg)} 人报名 · 不限`} />
        <Info
          label="主办方与打卡"
          value={`${event.organization_name ?? event.organizer ?? '—'} · ${event.checkin_required ? '强制签到' : '非强制签到'}`}
        />
      </div>

      {/* 行前工具栏：日历提醒 + 一键地图导航 */}
      <div className="panel" style={{ padding: 14, marginBottom: 16, display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)' }}>地点导航：</span>
          {navLinks.map((n) => (
            <a key={n.provider} href={n.url} target="_blank" rel="noopener noreferrer" className="btn btn-sm">
              {n.label}
            </a>
          ))}
        </div>
        <a href={`/api/events/${event.id}/ics`} className="btn btn-sm primary">
          导出日历提醒 (.ics)
        </a>
      </div>

      <div className="panel" style={{ padding: 18, marginBottom: 18 }}>
        <SignupButton
          eventId={event.id}
          authed={!!session}
          existingStatus={existingStatus}
          registrationId={registrationId}
          canCancel={canCancel}
          full={full && (!existingStatus || existingStatus === 'cancelled' || existingStatus === 'rejected')}
          eventStatus={event.status}
          selfSignupOpen={selfSignupOpen}
          allowedPayoutMethods={event.allowed_payout_methods}
          allowanceType={event.allowance_type}
          allowanceAmount={event.allowance_amount}
          boundChannels={boundChannels}
          kycRequired={event.require_kyc === 1 || globalRequireKyc}
          userKycStatus={userKycStatus}
        />
        {full && !existingStatus && selfSignupOpen && (event.status === 'open' || event.status === 'ongoing') ? (
          <div className="count-note" style={{ marginTop: 8 }}>
            名额已满，可关注后续空出名额。
          </div>
        ) : null}
        {session && !ownVolunteerId && selfSignupOpen && (event.status === 'open' || event.status === 'ongoing') ? (
          <div className="count-note" style={{ marginTop: 8 }}>
            报名后将自动为你建立参与者档案。
          </div>
        ) : null}
      </div>

      {event.summary ? <p style={{ lineHeight: 1.7, color: 'var(--text)' }}>{event.summary}</p> : null}
      {event.allowance_note ? (
        <div className="panel" style={{ marginTop: 14, padding: 12, background: 'var(--raised)', fontSize: 13 }}>
          <strong>活动补贴说明：</strong>
          {event.allowance_note}
          <div className="count-note" style={{ marginTop: 4 }}>
            注：本平台仅为活动组织管理工具，不收取押金、不经手任何资金；补贴（如适用）均由组织者直接向参与者发放。
          </div>
        </div>
      ) : null}
      {event.description && event.description !== event.summary ? (
        <section style={{ marginTop: 18 }}>
          <h2 style={{ fontSize: 16 }}>活动详情</h2>
          <p style={{ lineHeight: 1.8, color: 'var(--muted)' }}>{event.description}</p>
        </section>
      ) : null}
      {event.requirements && event.requirements !== '—' ? (
        <section style={{ marginTop: 18, padding: 14, background: 'var(--raised)', borderRadius: 8 }}>
          <h2 style={{ fontSize: 14, marginTop: 0 }}>参与要求</h2>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)', lineHeight: 1.7 }}>{event.requirements}</p>
        </section>
      ) : null}

      {event.checkin_lat !== null && event.checkin_lng !== null ? (
        <section style={{ marginTop: 18 }}>
          <h2 style={{ fontSize: 15, marginBottom: 8 }}>活动定位与签到区域</h2>
          <MapPicker
            lat={event.checkin_lat}
            lng={event.checkin_lng}
            radiusM={event.checkin_radius_m}
            onChange={() => {}}
            readonly
            height={220}
          />
        </section>
      ) : null}

      <div className="panel" style={{ marginTop: 18, padding: 14, display: 'flex', alignItems: 'center', gap: 14 }}>
        <img src={shareQr} alt="分享报名二维码" style={{ width: 84, height: 84 }} />
        <div>
          <div style={{ fontWeight: 600, fontSize: 14 }}>扫码分享或注册报名</div>
          <div className="count-note">扫描二维码可直接打开本场活动，未注册用户可快速注册并自动报名。</div>
        </div>
      </div>

      <p className="count-note" style={{ marginTop: 20 }}>
        {event.status === 'finished'
          ? `活动已结束 · 开始于 ${fmtDateTime(event.start_at)}`
          : event.status === 'cancelled'
            ? '活动已取消。'
            : `组织者 ${event.organization_name ?? event.organizer ?? '—'} · 开始 ${fmtDateTime(event.start_at)} · 平台零账户零资金经手`}
      </p>
    </article>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="panel" style={{ padding: 12 }}>
      <div style={{ fontSize: 11, color: 'var(--muted)' }}>{label}</div>
      <div style={{ fontWeight: 500, marginTop: 3 }} className="num">
        {value}
      </div>
    </div>
  );
}
