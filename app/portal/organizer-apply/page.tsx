'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import type { KycStatus, Organization, OrgType, Session } from '@/lib/types';
import { KycPill, OrgPill } from '@/components/Pill';
import { KycCard } from '@/components/KycCard';

export default function OrganizerApplyPage() {
  const router = useRouter();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [kycStatus, setKycStatus] = useState<KycStatus>('unverified');
  const [orgs, setOrgs] = useState<Organization[]>([]);

  // Account fields for guest onboarding
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  // Optional inline KYC for guest
  const [realName, setRealName] = useState('');
  const [idType, setIdType] = useState<'id_card' | 'passport' | 'other'>('id_card');
  const [idNumber, setIdNumber] = useState('');
  const [facePassed, setFacePassed] = useState(false);

  // Org fields
  const [orgName, setOrgName] = useState('');
  const [orgType, setOrgType] = useState<OrgType>('club');
  const [city, setCity] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [licenseNo, setLicenseNo] = useState('');
  const [description, setDescription] = useState('');

  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const me = await api<{ session: Session | null }>('/api/auth/me');
      setSession(me.session);
      if (me.session) {
        const [k, o] = await Promise.all([
          api<{ kyc: { kyc_status: KycStatus; real_name: string | null } }>('/api/kyc'),
          api<{ organizations: Organization[] }>('/api/organizations'),
        ]);
        setKycStatus(k.kyc.kyc_status);
        setOrgs(o.organizations);
        if (k.kyc.real_name && !contactName) setContactName(k.kyc.real_name);
        if (!contactEmail) setContactEmail(me.session.email);
      }
    } catch {
      setSession(null);
    }
  }, [contactEmail, contactName]);

  useEffect(() => {
    load();
  }, [load]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setDoneMsg(null);
    try {
      const res = await fetch('/api/portal/organizer-apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: session ? undefined : email,
          password: session ? undefined : password,
          name: session ? undefined : contactName,
          org_name: orgName,
          org_type: orgType,
          city: city || null,
          contact_name: contactName,
          contact_phone: contactPhone,
          contact_email: contactEmail || null,
          license_no: licenseNo || null,
          description: description || null,
          real_name: !session && realName ? realName : undefined,
          id_type: !session && idNumber ? idType : undefined,
          id_number: !session && idNumber ? idNumber : undefined,
          face_verified: facePassed,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || '提交入驻失败');

      setDoneMsg(
        d.status === 'approved'
          ? `组织「${orgName}」入驻并已自动化审核通过！现在可以进入后台发起活动。`
          : `组织「${orgName}」入驻申请已提交（初审状态：${d.auto_review_note ?? '待人工复核'}）。`,
      );
      setOrgName('');
      setLicenseNo('');
      setDescription('');
      await load();
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : '提交失败');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ maxWidth: 760, margin: '0 auto', display: 'grid', gap: 18 }}>
      <div>
        <h1 style={{ fontSize: 24, margin: '0 0 4px' }}>组织者快速入驻</h1>
        <p style={{ color: 'var(--muted)', margin: 0 }}>
          创建活动组织/主办方档案并提交联系方式与实名认证；每个实名账号及每套组织资料最多可创建 2 个组织，入驻通过并完成实名核验后即可发布活动。
        </p>
      </div>

      {session ? (
        <KycCard onVerified={load} />
      ) : null}

      {session && orgs.length > 0 ? (
        <section className="panel" style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ fontSize: 15, margin: 0 }}>我已创建的组织（{orgs.length} / 2）</h2>
            {session.role !== 'volunteer' ? (
              <Link href="/events" className="btn btn-sm primary">
                前往活动管理
              </Link>
            ) : null}
          </div>
          {orgs.map((o) => (
            <div key={o.id} className="panel" style={{ padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <div style={{ fontWeight: 600 }}>{o.name}</div>
                <div className="count-note">
                  联系人：{o.contact_name} ({o.contact_phone}) · {o.auto_review_note ?? o.review_note ?? '—'}
                </div>
              </div>
              <OrgPill status={o.status} />
            </div>
          ))}
        </section>
      ) : null}

      <form onSubmit={submit} className="panel form-grid" style={{ padding: 22 }}>
        <div className="field full" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ fontSize: 16, margin: 0 }}>填写组织入驻资料</h2>
          {session ? <KycPill status={kycStatus} /> : null}
        </div>

        {!session ? (
          <>
            <div className="field">
              <label htmlFor="oa-email">登录邮箱 *</label>
              <input id="oa-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="oa-pwd">登录密码（至少 6 位）*</label>
              <input id="oa-pwd" className="input" type="password" minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} required />
            </div>
          </>
        ) : null}

        <div className="field">
          <label htmlFor="oa-orgname">组织 / 主办方名称 *</label>
          <input id="oa-orgname" className="input" value={orgName} onChange={(e) => setOrgName(e.target.value)} placeholder="如 星辰户外俱乐部" required />
        </div>
        <div className="field">
          <label htmlFor="oa-type">主体类型</label>
          <select id="oa-type" className="input" value={orgType} onChange={(e) => setOrgType(e.target.value as OrgType)}>
            <option value="club">社群 / 俱乐部</option>
            <option value="enterprise">企业 / 机构</option>
            <option value="personal">个人主办方</option>
            <option value="other">其他组织</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="oa-cname">联系人姓名 *</label>
          <input id="oa-cname" className="input" value={contactName} onChange={(e) => setContactName(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor="oa-cphone">联系电话 *</label>
          <input id="oa-cphone" className="input" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor="oa-cemail">联系邮箱</label>
          <input id="oa-cemail" className="input" type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="oa-city">所在城市</label>
          <input id="oa-city" className="input" value={city} onChange={(e) => setCity(e.target.value)} />
        </div>
        <div className="field full">
          <label htmlFor="oa-lic">组织证件号 / 统一社会信用代码（可选，用于资料核验及同套资料限额校验）</label>
          <input id="oa-lic" className="input" value={licenseNo} onChange={(e) => setLicenseNo(e.target.value)} />
        </div>
        <div className="field full">
          <label htmlFor="oa-desc">组织简介与活动方向</label>
          <textarea id="oa-desc" className="input" value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>

        {!session ? (
          <div className="field full" style={{ borderTop: '1px solid var(--border)', paddingTop: 12, display: 'grid', gap: 10 }}>
            <div style={{ fontWeight: 600, fontSize: 13 }}>申请人实名与人脸核验（可选先填，或入驻后再在个人中心认证；发布活动前必须完成）</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
              <input className="input" placeholder="真实姓名" value={realName} onChange={(e) => setRealName(e.target.value)} />
              <select className="input" value={idType} onChange={(e) => setIdType(e.target.value as 'id_card' | 'passport' | 'other')}>
                <option value="id_card">身份证</option>
                <option value="passport">护照</option>
                <option value="other">其他</option>
              </select>
              <input className="input" placeholder="证件号码" value={idNumber} onChange={(e) => setIdNumber(e.target.value)} />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span className="count-note">{facePassed ? '已完成模拟人脸核验' : '点击右侧按钮模拟人脸活体核验'}</span>
              <button type="button" className={`btn btn-sm ${facePassed ? 'primary' : ''}`} onClick={() => setFacePassed(true)}>
                {facePassed ? '人脸核验已通过' : '模拟人脸核验'}
              </button>
            </div>
          </div>
        ) : null}

        {err ? <p className="form-error full">{err}</p> : null}
        {doneMsg ? <p className="count-note full" style={{ color: 'var(--positive)', fontWeight: 500 }}>{doneMsg}</p> : null}

        <div className="full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          {!session ? <Link href="/login?next=/portal/organizer-apply" className="btn">已有账号先登录</Link> : null}
          <button type="submit" className="btn primary" disabled={busy}>
            {busy ? '提交中…' : '提交组织入驻'}
          </button>
        </div>
      </form>
    </div>
  );
}
