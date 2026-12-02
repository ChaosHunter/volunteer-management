'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type { VEvent } from '@/lib/types';
import { api } from '@/lib/api';
import { fmtDate, fmtTime, fmtNum } from '@/lib/format';
import { formatMoneyYuan, payoutMethodLabel } from '@/lib/event-utils';
import { Icon } from '@/components/Icon';

const SORTS = [
  { value: 'newest', label: '最新发布' },
  { value: 'start_asc', label: '即将开始' },
  { value: 'slots_desc', label: '剩余名额最多' },
  { value: 'distance_asc', label: '距我最近' },
];

export function PortalEventsClient({
  initialEvents,
  categories,
  selfSignupOpen,
}: {
  initialEvents: VEvent[];
  categories: string[];
  selfSignupOpen: boolean;
}) {
  const [events, setEvents] = useState<VEvent[]>(initialEvents);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState('newest');
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [payoutMethod, setPayoutMethod] = useState('');
  const [userCoord, setUserCoord] = useState<{ lat: number; lng: number } | null>(null);
  const [locStatus, setLocStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(
    async (coord = userCoord) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ public: '1', sort });
        if (q) params.set('q', q);
        if (category) params.set('category', category);
        if (onlyAvailable) params.set('available', '1');
        if (payoutMethod) params.set('payout_method', payoutMethod);
        if (coord) {
          params.set('lat', String(coord.lat));
          params.set('lng', String(coord.lng));
        }
        const d = await api<{ events: VEvent[] }>(`/api/events?${params}`);
        setEvents(d.events);
      } catch {
        /* keep current */
      } finally {
        setLoading(false);
      }
    },
    [q, category, sort, onlyAvailable, payoutMethod, userCoord],
  );

  useEffect(() => {
    const t = setTimeout(() => {
      load();
    }, 150);
    return () => clearTimeout(t);
  }, [load]);

  function requestLocation(nextSort?: string) {
    if (!navigator.geolocation) {
      setLocStatus('当前浏览器不支持定位');
      return;
    }
    setLocStatus('正在获取位置…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coord = { lat: Number(pos.coords.latitude.toFixed(6)), lng: Number(pos.coords.longitude.toFixed(6)) };
        setUserCoord(coord);
        setLocStatus('已定位，按距离排序可用');
        if (nextSort) setSort(nextSort);
        else load(coord);
      },
      () => {
        setLocStatus('定位权限被拒绝');
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  function handleSortChange(next: string) {
    if (next === 'distance_asc' && !userCoord) {
      requestLocation('distance_asc');
      return;
    }
    setSort(next);
  }

  return (
    <>
      <h1 style={{ fontSize: 24, margin: '0 0 4px' }}>活动大厅</h1>
      <p style={{ color: 'var(--muted)', marginTop: 4, marginBottom: 16 }}>
        {selfSignupOpen ? '浏览最新线下与线上活动，支持一键导航、日历提醒与定位/扫码签到。' : '当前未开放自助报名，请联系组织者报名。'}
        {' '}共 {fmtNum(events.length)} 场{loading ? '（更新中…）' : ''}。
      </p>

      <div className="toolbar portal-filter" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div className="search">
          <Icon name="search" />
          <input
            className="input"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="搜索活动、地点、城市"
            aria-label="搜索活动名称、地点、城市、分类"
          />
        </div>
        <select className="input" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="按分类筛选" style={{ width: 130 }}>
          <option value="">全部分类</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select className="input" value={payoutMethod} onChange={(e) => setPayoutMethod(e.target.value)} aria-label="按直付方式筛选" style={{ width: 145 }}>
          <option value="">全部补贴方式</option>
          <option value="wechat">微信直转</option>
          <option value="alipay">支付宝直转</option>
          <option value="cash">现场现金</option>
        </select>
        <select className="input" value={sort} onChange={(e) => handleSortChange(e.target.value)} aria-label="排序方式" style={{ width: 145 }}>
          {SORTS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 13, cursor: 'pointer' }}>
          <input type="checkbox" checked={onlyAvailable} onChange={(e) => setOnlyAvailable(e.target.checked)} />
          <span>仅看可报名</span>
        </label>
        <button type="button" className="btn btn-sm" onClick={() => requestLocation()}>
          {userCoord ? '刷新定位' : '获取位置'}
        </button>
      </div>
      {locStatus ? <div className="count-note" style={{ marginBottom: 12 }}>{locStatus}</div> : null}

      {events.length === 0 ? (
        <div className="empty">没有符合条件的活动。</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 310px), 1fr))', gap: 16 }}>
          {events.map((e) => {
            const reg = e.occupied_count ?? e.approved_count ?? 0;
            const cap = e.capacity ?? 0;
            const full = cap > 0 && reg >= cap;
            const allowanceBadge =
              e.allowance_type === 'fixed'
                ? `补贴参考 ${formatMoneyYuan(e.allowance_amount)}/次`
                : e.allowance_type === 'hourly'
                  ? `补贴参考 ${formatMoneyYuan(e.allowance_amount)}/时`
                  : null;
            return (
              <Link key={e.id} href={`/portal/events/${e.id}`} className="panel event-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <span className="pill" style={{ height: 20, fontSize: 11 }}>{e.category}</span>
                    {allowanceBadge ? (
                      <span className="pill pos" style={{ height: 20, fontSize: 11 }}>{allowanceBadge}</span>
                    ) : null}
                  </div>
                  <span className={`pill num ${full ? 'neg' : ''}`} style={{ height: 20, fontSize: 11 }} title="已报名人数含待审核">
                    {cap ? `${reg} / ${cap}` : `${reg} 人`}
                    {full ? ' 已满' : ''}
                  </span>
                </div>
                <h3>{e.title}</h3>
                <div className="event-meta num">
                  {fmtDate(e.start_at)} {fmtTime(e.start_at)}–{fmtTime(e.end_at)} · {e.location ?? e.city ?? '待定'}
                  {typeof e.distance_m === 'number'
                    ? ` · 距你 ${e.distance_m >= 1000 ? `${(e.distance_m / 1000).toFixed(1)}km` : `${e.distance_m}m`}`
                    : ''}
                </div>
                {e.summary ? <p className="event-summary">{e.summary}</p> : null}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 'auto', paddingTop: 6 }}>
                  {e.require_kyc ? <span className="pill warn" style={{ fontSize: 11, height: 20 }}>需实名认证</span> : null}
                  {e.geofence_enabled ? <span className="pill" style={{ fontSize: 11, height: 20 }}>需定位/扫码签到</span> : null}
                  {e.allowance_type !== 'none' && e.allowance_amount > 0
                    ? e.allowed_payout_methods?.map((m) => (
                        <span key={m} className="pill" style={{ fontSize: 11, height: 20 }}>
                          {payoutMethodLabel(m)}
                        </span>
                      ))
                    : null}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
