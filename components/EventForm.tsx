'use client';

import { useState } from 'react';
import type { VEvent, EventStatus } from '@/lib/types';

const CATEGORIES = ['社区服务', '环保', '教育', '医疗', '敬老', '灾害救援', '文体', '动物', '其他'];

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
  const [title, setTitle] = useState(initial?.title ?? '');
  const [category, setCategory] = useState(initial?.category ?? '社区服务');
  const [summary, setSummary] = useState(initial?.summary ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [location, setLocation] = useState(initial?.location ?? '');
  const [city, setCity] = useState(initial?.city ?? '');
  const [start, setStart] = useState(toLocalInput(initial?.start_at));
  const [end, setEnd] = useState(toLocalInput(initial?.end_at));
  const [capacity, setCapacity] = useState(String(initial?.capacity ?? 0));
  const [status, setStatus] = useState<EventStatus>(initial?.status ?? 'open');
  const [requirements, setRequirements] = useState(initial?.requirements ?? '');
  const [organizer, setOrganizer] = useState(initial?.organizer ?? '');
  const [error, setError] = useState<string | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!start || !end) { setError('请填写开始和结束时间'); return; }
    if (new Date(end).getTime() <= new Date(start).getTime()) { setError('结束时间需晚于开始时间。'); return; }
    setError(null);
    onSubmit({
      title: title.trim(),
      category,
      summary: summary.trim() || null,
      description: description.trim() || null,
      location: location.trim() || null,
      city: city.trim() || null,
      start_at: start ? new Date(start).toISOString() : null,
      end_at: end ? new Date(end).toISOString() : null,
      capacity: Number(capacity) || 0,
      status,
      requirements: requirements.trim() || null,
      organizer: organizer.trim() || null,
    });
  }

  return (
    <form onSubmit={submit} className="form-grid">
      <div className="field full">
        <label htmlFor="e-title">活动名称 *</label>
        <input id="e-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} required />
      </div>
      <div className="field">
        <label htmlFor="e-cat">分类</label>
        <select id="e-cat" className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="e-status">状态</label>
        <select id="e-status" className="input" value={status} onChange={(e) => setStatus(e.target.value as EventStatus)}>
          <option value="draft">草稿</option>
          <option value="open">报名中</option>
          <option value="ongoing">进行中</option>
          <option value="finished">已结束</option>
          <option value="cancelled">已取消</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor="e-start">开始时间 *</label>
        <input id="e-start" className="input" type="datetime-local" value={start} onChange={(e) => { setStart(e.target.value); setError(null); }} required aria-invalid={!!error} aria-describedby={error ? 'e-time-error' : undefined} />
      </div>
      <div className="field">
        <label htmlFor="e-end">结束时间 *</label>
        <input id="e-end" className="input" type="datetime-local" value={end} onChange={(e) => { setEnd(e.target.value); setError(null); }} required aria-invalid={!!error} aria-describedby={error ? 'e-time-error' : undefined} />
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
        <label htmlFor="e-cap">名额（0 为不限）</label>
        <input id="e-cap" className="input" type="number" min={0} value={capacity} onChange={(e) => setCapacity(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="e-org">组织者</label>
        <input id="e-org" className="input" value={organizer} onChange={(e) => setOrganizer(e.target.value)} />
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
      {error ? <p className="form-error full" id="e-time-error" role="alert">{error}</p> : null}
      <div className="full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <button type="button" className="btn" onClick={onCancel}>取消</button>
        <button type="submit" className="btn primary" disabled={submitting}>{submitting ? '保存中…' : '保存'}</button>
      </div>
    </form>
  );
}
