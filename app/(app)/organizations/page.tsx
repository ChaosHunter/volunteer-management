'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import type { Organization } from '@/lib/types';
import { fmtDateTime } from '@/lib/format';
import { KycPill, OrgPill } from '@/components/Pill';
import { useSession } from '@/components/SessionContext';
import { Toast } from '@/components/Toast';

export default function OrganizationsPage() {
  const session = useSession();
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await api<{ organizations: Organization[] }>('/api/organizations');
      setOrgs(d.organizations);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2400);
  }

  async function review(id: string, decision: 'approve' | 'reject' | 'suspend') {
    try {
      await api(`/api/organizations/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, note: notes[id] || undefined }),
      });
      notify(decision === 'approve' ? '已审核通过' : decision === 'reject' ? '已驳回' : '已暂停');
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : '操作失败');
    }
  }

  const isAdmin = session?.role === 'admin';

  return (
    <>
      <div className="title-row">
        <div>
          <h1>{isAdmin ? '组织入驻与审核' : '我的组织'}</h1>
          <div className="sub">管理主办方入驻资料、实名核验状态与在办活动容量统计</div>
        </div>
        <div className="actions">
          <Link href="/portal/organizer-apply" className="btn primary">
            新建 / 申请组织
          </Link>
        </div>
      </div>

      <section className="panel" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-wrap">
          <table className="t-cards" aria-label="组织列表" aria-busy={loading}>
            <thead>
              <tr>
                <th>组织名称</th>
                <th>联系人 / 联系方式</th>
                <th>申请人实名</th>
                <th>自动化初审</th>
                <th>在办活动 / 名额</th>
                <th>状态</th>
                {isAdmin ? <th aria-label="审核操作" /> : null}
              </tr>
            </thead>
            <tbody>
              {orgs.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 7 : 6}>
                    <div className="empty">{loading ? '加载中…' : '暂无组织记录。'}</div>
                  </td>
                </tr>
              ) : (
                orgs.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <div style={{ fontWeight: 500 }}>{o.name}</div>
                      <div className="sub" style={{ fontSize: 12, color: 'var(--muted)' }}>
                        {o.org_type} · {o.city ?? '—'} · {fmtDateTime(o.created_at)}
                      </div>
                    </td>
                    <td style={{ fontSize: 12 }}>
                      <div>{o.contact_name} · {o.contact_phone}</div>
                      {o.contact_email ? <div style={{ color: 'var(--muted)' }}>{o.contact_email}</div> : null}
                    </td>
                    <td>
                      <div style={{ fontSize: 12, marginBottom: 3 }}>{o.owner_name ?? '—'}</div>
                      {o.owner_kyc_status ? <KycPill status={o.owner_kyc_status} /> : null}
                    </td>
                    <td style={{ fontSize: 12, maxWidth: 220 }}>
                      <div>{o.auto_review_status}</div>
                      {o.auto_review_note ? <div style={{ color: 'var(--muted)' }}>{o.auto_review_note}</div> : null}
                    </td>
                    <td className="num" style={{ fontSize: 12 }}>
                      {o.active_events_count ?? 0} 场 / {o.active_capacity_sum ?? 0} 人
                    </td>
                    <td>
                      <OrgPill status={o.status} />
                      {o.review_note ? <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3 }}>{o.review_note}</div> : null}
                    </td>
                    {isAdmin ? (
                      <td className="n" style={{ whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                          <input
                            className="input"
                            style={{ width: 140, height: 28, fontSize: 12 }}
                            placeholder="审核备注"
                            value={notes[o.id] ?? ''}
                            onChange={(e) => setNotes((p) => ({ ...p, [o.id]: e.target.value }))}
                          />
                          {o.status !== 'approved' ? (
                            <button className="btn primary btn-sm" onClick={() => review(o.id, 'approve')}>
                              通过
                            </button>
                          ) : null}
                          {o.status !== 'rejected' ? (
                            <button className="btn btn-sm" onClick={() => review(o.id, 'reject')}>
                              驳回
                            </button>
                          ) : null}
                        </div>
                      </td>
                    ) : null}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Toast message={toast} />
    </>
  );
}
