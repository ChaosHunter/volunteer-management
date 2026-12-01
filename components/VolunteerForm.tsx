'use client';

import { useState } from 'react';
import type { Volunteer, VolunteerStatus } from '@/lib/types';

export function VolunteerForm({
  initial,
  onSubmit,
  onCancel,
  submitting,
}: {
  initial?: Partial<Volunteer>;
  onSubmit: (data: Record<string, unknown>) => void;
  onCancel: () => void;
  submitting?: boolean;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [gender, setGender] = useState(initial?.gender ?? '');
  const [phone, setPhone] = useState(initial?.phone ?? '');
  const [email, setEmail] = useState(initial?.email ?? '');
  const [city, setCity] = useState(initial?.city ?? '');
  const [org, setOrg] = useState(initial?.org ?? '');
  const [title, setTitle] = useState(initial?.title ?? '');
  const [skills, setSkills] = useState((initial?.skills ?? []).join('，'));
  const [interests, setInterests] = useState((initial?.interests ?? []).join('，'));
  const [status, setStatus] = useState<VolunteerStatus>(initial?.status ?? 'active');
  const [note, setNote] = useState(initial?.note ?? '');

  function splitList(s: string): string[] {
    return s.split(/[，,、\s]+/).map((x) => x.trim()).filter(Boolean);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    onSubmit({
      name: name.trim(),
      gender: gender || null,
      phone: phone.trim() || null,
      email: email.trim() || null,
      city: city.trim() || null,
      org: org.trim() || null,
      title: title.trim() || null,
      skills: splitList(skills),
      interests: splitList(interests),
      status,
      note: note.trim() || null,
    });
  }

  return (
    <form onSubmit={submit} className="form-grid">
      <div className="field">
        <label htmlFor="v-name">姓名 *</label>
        <input id="v-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required />
      </div>
      <div className="field">
        <label htmlFor="v-gender">性别</label>
        <select id="v-gender" className="input" value={gender ?? ''} onChange={(e) => setGender(e.target.value)}>
          <option value="">未填写</option>
          <option value="女">女</option>
          <option value="男">男</option>
          <option value="其他">其他</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor="v-phone">电话</label>
        <input id="v-phone" className="input" value={phone ?? ''} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
      </div>
      <div className="field">
        <label htmlFor="v-email">邮箱</label>
        <input id="v-email" className="input" type="email" value={email ?? ''} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="v-city">城市</label>
        <input id="v-city" className="input" value={city ?? ''} onChange={(e) => setCity(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="v-org">所属组织</label>
        <input id="v-org" className="input" value={org ?? ''} onChange={(e) => setOrg(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="v-title">角色 / 职位</label>
        <input id="v-title" className="input" value={title ?? ''} onChange={(e) => setTitle(e.target.value)} placeholder="如 社区服务、环保项目" />
      </div>
      <div className="field">
        <label htmlFor="v-status">状态</label>
        <select id="v-status" className="input" value={status} onChange={(e) => setStatus(e.target.value as VolunteerStatus)}>
          <option value="active">活跃</option>
          <option value="pending">待审核</option>
          <option value="inactive">停用</option>
          <option value="blacklisted">黑名单</option>
        </select>
      </div>
      <div className="field full">
        <label htmlFor="v-skills">技能（用逗号分隔）</label>
        <input id="v-skills" className="input" value={skills} onChange={(e) => setSkills(e.target.value)} placeholder="如 急救，摄影，教学" />
      </div>
      <div className="field full">
        <label htmlFor="v-interests">兴趣（用逗号分隔）</label>
        <input id="v-interests" className="input" value={interests} onChange={(e) => setInterests(e.target.value)} placeholder="如 环保，儿童，敬老" />
      </div>
      <div className="field full">
        <label htmlFor="v-note">备注</label>
        <textarea id="v-note" className="input" value={note ?? ''} onChange={(e) => setNote(e.target.value)} />
      </div>
      <div className="full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <button type="button" className="btn" onClick={onCancel}>取消</button>
        <button type="submit" className="btn primary" disabled={submitting}>{submitting ? '保存中…' : '保存'}</button>
      </div>
    </form>
  );
}
