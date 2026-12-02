'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { FaceVerifyStatus, KycStatus } from '@/lib/types';
import { KycPill } from './Pill';

interface KycState {
  kyc_status: KycStatus;
  real_name: string | null;
  id_type: 'id_card' | 'passport' | 'other' | null;
  id_number_masked: string | null;
  face_verify_status: FaceVerifyStatus;
  face_verified_at: string | null;
  kyc_note: string | null;
}

export function KycCard({ onVerified }: { onVerified?: () => void }) {
  const [kyc, setKyc] = useState<KycState | null>(null);
  const [realName, setRealName] = useState('');
  const [idType, setIdType] = useState<'id_card' | 'passport' | 'other'>('id_card');
  const [idNumber, setIdNumber] = useState('');
  const [facePassed, setFacePassed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await api<{ kyc: KycState }>('/api/kyc');
      setKyc(d.kyc);
      if (d.kyc.real_name) setRealName(d.kyc.real_name);
      if (d.kyc.id_type) setIdType(d.kyc.id_type);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await api<{ kyc_status: KycStatus; note: string }>('/api/kyc/verify', {
        method: 'POST',
        body: JSON.stringify({
          real_name: realName,
          id_type: idType,
          id_number: idNumber,
          face_verified: facePassed,
        }),
      });
      setMsg(res.note);
      setIdNumber('');
      await load();
      if (res.kyc_status === 'verified') onVerified?.();
    } catch (e) {
      setErr(e instanceof Error ? e.message : '认证失败');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="kyc" className="panel" style={{ display: 'grid', gap: 12 }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: 0 }}>
        <div>
          <h2 style={{ fontSize: 15, margin: 0 }}>实名认证与人脸核验（流程预留）</h2>
          <span className="meta">仅存储证件号掩码与不可逆摘要；用于活动报名实名限制及组织者发布活动核验</span>
        </div>
        {kyc ? <KycPill status={kyc.kyc_status} /> : null}
      </header>

      {kyc?.kyc_status === 'verified' ? (
        <div style={{ padding: 12, background: 'var(--raised)', borderRadius: 8, fontSize: 13 }}>
          <div>
            已认证姓名：<strong>{kyc.real_name}</strong> · 证件号：<span className="mono">{kyc.id_number_masked}</span>
          </div>
          <div className="count-note" style={{ marginTop: 4 }}>
            人脸活体核验：{kyc.face_verify_status === 'passed' ? '已通过' : '未完成'}
            {kyc.kyc_note ? ` · ${kyc.kyc_note}` : ''}
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="form-grid">
          <div className="field">
            <label htmlFor="kyc-name">真实姓名 *</label>
            <input id="kyc-name" className="input" value={realName} onChange={(e) => setRealName(e.target.value)} required />
          </div>
          <div className="field">
            <label htmlFor="kyc-type">证件类型</label>
            <select id="kyc-type" className="input" value={idType} onChange={(e) => setIdType(e.target.value as 'id_card' | 'passport' | 'other')}>
              <option value="id_card">居民身份证（18位）</option>
              <option value="passport">护照</option>
              <option value="other">其他有效证件</option>
            </select>
          </div>
          <div className="field full">
            <label htmlFor="kyc-id">证件号码 *</label>
            <input
              id="kyc-id"
              className="input"
              placeholder={idType === 'id_card' ? '请输入 18 位身份证号' : '请输入证件号码'}
              value={idNumber}
              onChange={(e) => setIdNumber(e.target.value)}
              required
            />
          </div>
          <div className="field full" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, padding: 10, background: 'var(--raised)', borderRadius: 8 }}>
            <div>
              <div style={{ fontWeight: 500, fontSize: 13 }}>人脸识别核验（模拟通道）</div>
              <div className="count-note">{facePassed ? '已完成模拟活体检测' : '点击右侧按钮模拟完成刷脸活体核验'}</div>
            </div>
            <button
              type="button"
              className={`btn btn-sm ${facePassed ? 'primary' : ''}`}
              onClick={() => setFacePassed(true)}
            >
              {facePassed ? '人脸核验已通过' : '模拟人脸活体核验'}
            </button>
          </div>
          {err ? <p className="form-error full">{err}</p> : null}
          {msg ? <p className="count-note full" style={{ color: 'var(--positive)' }}>{msg}</p> : null}
          <div className="full" style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="btn primary" disabled={busy}>
              {busy ? '核验中…' : '提交实名认证'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
