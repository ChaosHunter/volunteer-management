'use client';

import { useEffect, useState } from 'react';
import type { AllowanceType, EventCategory, EventStatus, Organization, PayoutMethod, VEvent } from '@/lib/types';
import { api } from '@/lib/api';
import { MapPicker } from './MapPicker';

const FALLBACK_CATEGORIES = ['社群聚会', '户外运动', '展览演出', '沙龙培训', '赛事保障', '市集快闪', '摄影打卡', '其他'];

function toLocalInput(iso: string | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function EventForm({
  initial,
  onSubmit,
  onCancel,
  submitting,
}: {
  initial?: Partial<VEvent>;
  onSubmit: (data: Record<string, unknown>) => void;
  onCancel: () => void;
  submitting?: boolean;
}) {
  const [categories, setCategories] = useState<string[]>(FALLBACK_CATEGORIES);
  const [orgs, setOrgs] = useState<Organization[]>([]);

  const [title, setTitle] = useState(initial?.title ?? '');
  const [category, setCategory] = useState(initial?.category ?? '社群聚会');
  const [organizationId, setOrganizationId] = useState(initial?.organization_id ?? '');
  const [summary, setSummary] = useState(initial?.summary ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [location, setLocation] = useState(initial?.location ?? '');
  const [city, setCity] = useState(initial?.city ?? '');
  const [start, setStart] = useState(toLocalInput(initial?.start_at));
  const [end, setEnd] = useState(toLocalInput(initial?.end_at));
  const [capacity, setCapacity] = useState(String(initial?.capacity ?? 10));
  const [status, setStatus] = useState<EventStatus>(initial?.status ?? 'open');
  const [requirements, setRequirements] = useState(initial?.requirements ?? '');
  const [organizer, setOrganizer] = useState(initial?.organizer ?? '');
  const [requireKyc, setRequireKyc] = useState(initial?.require_kyc === 1);

  const [checkinRequired, setCheckinRequired] = useState(initial?.checkin_required !== 0);
  const [geofenceEnabled, setGeofenceEnabled] = useState(initial?.geofence_enabled === 1);
  const [checkinLat, setCheckinLat] = useState<number | null>(initial?.checkin_lat ?? null);
  const [checkinLng, setCheckinLng] = useState<number | null>(initial?.checkin_lng ?? null);
  const [checkinRadiusM, setCheckinRadiusM] = useState<number>(initial?.checkin_radius_m ?? 200);

  const [allowanceType, setAllowanceType] = useState<AllowanceType>(initial?.allowance_type ?? 'none');
  const [allowanceYuan, setAllowanceYuan] = useState(
    initial?.allowance_amount ? String(initial.allowance_amount / 100) : '0',
  );
  const [allowanceNote, setAllowanceNote] = useState(initial?.allowance_note ?? '');
  const [payoutMethods, setPayoutMethods] = useState<PayoutMethod[]>(
    initial?.allowed_payout_methods?.length ? initial.allowed_payout_methods : ['wechat', 'alipay', 'cash'],
  );

  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ categories: EventCategory[] }>('/api/categories')
      .then((d) => {
        if (d.categories.length > 0) {
          const names = d.categories.map((c) => c.name);
          setCategories(names);
          if (!initial?.category && !names.includes(category)) setCategory(names[0]);
        }
      })
      .catch(() => {});
    api<{ organizations: Organization[] }>('/api/organizations')
      .then((d) => {
        const approved = d.organizations.filter((o) => o.status === 'approved');
        setOrgs(approved);
        if (!organizationId && approved.length > 0) setOrganizationId(approved[0].id);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const capNum = Number(capacity) || 0;
  const allowanceCents = Math.max(0, Math.round((Number(allowanceYuan) || 0) * 100));
  const durationHours =
    start && end && new Date(end).getTime() > new Date(start).getTime()
      ? Math.round(((new Date(end).getTime() - new Date(start).getTime()) / 3600000) * 100) / 100
      : 0;
  const estimatedBudgetCents =
    allowanceType === 'none' || allowanceCents <= 0 || capNum <= 0
      ? 0
      : allowanceType === 'fixed'
        ? capNum * allowanceCents
        : Math.round(capNum * durationHours * allowanceCents);

  function toggleMethod(m: PayoutMethod) {
    setPayoutMethods((prev) => {
      if (prev.includes(m)) {
        const next = prev.filter((x) => x !== m);
        return next.length > 0 ? next : prev;
      }
      return [...prev, m];
    });
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!start || !end) {
      setError('请填写开始和结束时间');
      return;
    }
    if (new Date(end).getTime() <= new Date(start).getTime()) {
      setError('结束时间需晚于开始时间。');
      return;
    }
    if (geofenceEnabled && (checkinLat === null || checkinLng === null)) {
      setError('已开启签到区域限制，请在地图上标记或填写经纬度坐标。');
      return;
    }
    if (allowanceType !== 'none' && allowanceCents > 0 && capNum <= 0) {
      setError('包含活动补贴参考时，必须设置大于 0 的招募名额以核算参考总额。');
      return;
    }
    setError(null);
    onSubmit({
      title: title.trim(),
      category,
      organization_id: organizationId || null,
      summary: summary.trim() || null,
      description: description.trim() || null,
      location: location.trim() || null,
      city: city.trim() || null,
      start_at: start ? new Date(start).toISOString() : null,
      end_at: end ? new Date(end).toISOString() : null,
      capacity: capNum,
      status,
      require_kyc: requireKyc ? 1 : 0,
      requirements: requirements.trim() || null,
      organizer: organizer.trim() || null,
      checkin_required: checkinRequired ? 1 : 0,
      geofence_enabled: geofenceEnabled ? 1 : 0,
      checkin_lat: checkinLat,
      checkin_lng: checkinLng,
      checkin_radius_m: checkinRadiusM,
      allowance_type: allowanceType,
      allowance_amount: allowanceType === 'none' ? 0 : allowanceCents,
      allowance_note: allowanceNote.trim() || null,
      allowed_payout_methods: payoutMethods,
    });
  }

  return (
    <form onSubmit={submit} className="form-grid">
      <div className="field full">
        <label htmlFor="e-title">活动名称 *</label>
        <input id="e-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} required />
      </div>
      <div className="field">
        <label htmlFor="e-cat">活动分类（管理员可预置）</label>
        <select id="e-cat" className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="e-status">状态</label>
        <select id="e-status" className="input" value={status} onChange={(e) => setStatus(e.target.value as EventStatus)}>
          <option value="draft">草稿</option>
          <option value="open">报名中</option>
          <option value="pending_review">提交平台审核</option>
          <option value="ongoing">进行中</option>
          <option value="finished">已结束</option>
          <option value="cancelled">已取消</option>
        </select>
      </div>
      {orgs.length > 0 ? (
        <div className="field full">
          <label htmlFor="e-org-select">所属已认证组织</label>
          <select id="e-org-select" className="input" value={organizationId} onChange={(e) => setOrganizationId(e.target.value)}>
            {orgs.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name} ({o.contact_name})
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <div className="field">
        <label htmlFor="e-start">开始时间 *</label>
        <input
          id="e-start"
          className="input"
          type="datetime-local"
          value={start}
          onChange={(e) => {
            setStart(e.target.value);
            setError(null);
          }}
          required
        />
      </div>
      <div className="field">
        <label htmlFor="e-end">结束时间 *</label>
        <input
          id="e-end"
          className="input"
          type="datetime-local"
          value={end}
          onChange={(e) => {
            setEnd(e.target.value);
            setError(null);
          }}
          required
        />
      </div>
      <div className="field">
        <label htmlFor="e-loc">地点</label>
        <input id="e-loc" className="input" value={location} onChange={(e) => setLocation(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="e-city">城市</label>
        <input id="e-city" className="input" value={city} onChange={(e) => setCity(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="e-cap">名额（受全站上限约束）</label>
        <input id="e-cap" className="input" type="number" min={0} value={capacity} onChange={(e) => setCapacity(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="e-org">组织者展示名称</label>
        <input id="e-org" className="input" value={organizer} onChange={(e) => setOrganizer(e.target.value)} />
      </div>

      {/* 准入实名与签到围栏设置 */}
      <div className="field full" style={{ borderTop: '1px solid var(--border)', paddingTop: 12, marginTop: 4 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, marginBottom: 10 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              className="switch"
              checked={requireKyc}
              onChange={(e) => setRequireKyc(e.target.checked)}
            />
            <span style={{ fontWeight: 500, fontSize: 13 }}>要求参与者实名认证后报名</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              className="switch"
              checked={checkinRequired}
              onChange={(e) => setCheckinRequired(e.target.checked)}
            />
            <span style={{ fontWeight: 500, fontSize: 13 }}>开启强制签到签退</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              className="switch"
              checked={geofenceEnabled}
              onChange={(e) => setGeofenceEnabled(e.target.checked)}
            />
            <span style={{ fontWeight: 500, fontSize: 13 }}>开启签到区域限制（电子围栏）</span>
          </label>
        </div>
        <MapPicker
          lat={checkinLat}
          lng={checkinLng}
          radiusM={checkinRadiusM}
          onChange={(la, ln) => {
            setCheckinLat(la);
            setCheckinLng(ln);
          }}
          onRadiusChange={setCheckinRadiusM}
          height={220}
        />
      </div>

      {/* 活动补贴参考与直付方式 */}
      <div className="field full" style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
        <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>活动补贴参考与直付方式（可选）</div>
        <div className="count-note" style={{ marginBottom: 10 }}>
          平台零账户、零归集、零代发；如活动包含交通/餐食补贴，将仅在后台汇总核对清单，由组织者直接扫码或现金转给参与者。
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          <div className="field">
            <label htmlFor="e-allow-type">补贴标准类型</label>
            <select
              id="e-allow-type"
              className="input"
              value={allowanceType}
              onChange={(e) => setAllowanceType(e.target.value as AllowanceType)}
            >
              <option value="none">无补贴（仅记录活动参与时长）</option>
              <option value="fixed">单次固定补贴参考（交通/餐补）</option>
              <option value="hourly">按出勤时长补贴参考（元/小时）</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="e-allow-amt">{allowanceType === 'hourly' ? '补贴参考（元/小时）' : '补贴参考（元/人）'}</label>
            <input
              id="e-allow-amt"
              className="input"
              type="number"
              min={0}
              step="0.5"
              disabled={allowanceType === 'none'}
              value={allowanceType === 'none' ? '0' : allowanceYuan}
              onChange={(e) => setAllowanceYuan(e.target.value)}
            />
          </div>
        </div>

        <div className="field" style={{ marginTop: 8 }}>
          <label htmlFor="e-allow-note">补贴说明</label>
          <input
            id="e-allow-note"
            className="input"
            value={allowanceNote}
            onChange={(e) => setAllowanceNote(e.target.value)}
            placeholder="可选填写补贴用途或发放约定"
          />
        </div>

        <div className="count-note" style={{ marginTop: 8 }}>
          预计参考补贴总额：<strong style={{ color: 'var(--text)' }}>¥{(estimatedBudgetCents / 100).toFixed(2)}</strong>
          {durationHours > 0 ? `（活动时长 ${durationHours} 小时 × ${capNum} 人）` : ''}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center', marginTop: 10 }}>
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>组织者支持直付方式：</span>
          {(['wechat', 'alipay', 'cash'] as PayoutMethod[]).map((m) => (
            <label key={m} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
              <input type="checkbox" checked={payoutMethods.includes(m)} onChange={() => toggleMethod(m)} />
              <span>{m === 'wechat' ? '微信扫码直转' : m === 'alipay' ? '支付宝扫码直转' : '现场现金'}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="field full">
        <label htmlFor="e-summary">一句话简介</label>
        <input id="e-summary" className="input" value={summary ?? ''} onChange={(e) => setSummary(e.target.value)} />
      </div>
      <div className="field full">
        <label htmlFor="e-desc">详细说明</label>
        <textarea id="e-desc" className="input" value={description ?? ''} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <div className="field full">
        <label htmlFor="e-req">参与要求</label>
        <textarea id="e-req" className="input" value={requirements ?? ''} onChange={(e) => setRequirements(e.target.value)} />
      </div>
      {error ? (
        <p className="form-error full" id="e-time-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <button type="button" className="btn" onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="btn primary" disabled={submitting}>
          {submitting ? '保存中…' : '保存'}
        </button>
      </div>
    </form>
  );
}
