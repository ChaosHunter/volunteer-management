'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import type { VEvent, Registration, Volunteer, AllowanceDisbursementItem } from '@/lib/types';
import { fmtDate, fmtTime, fmtDateTime, fmtHours, fmtNum } from '@/lib/format';
import { formatMoneyYuan, payoutMethodLabel } from '@/lib/event-utils';
import { DisbursementPill, EventPill, RegPill } from '@/components/Pill';
import { Panel } from '@/components/Panel';
import { Kpi, KpiStrip } from '@/components/Kpi';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Dialog } from '@/components/Dialog';
import { Toast } from '@/components/Toast';
import { MapPicker } from '@/components/MapPicker';
import { useSession } from '@/components/SessionContext';

interface QrPack {
  signupUrl: string;
  signupQr: string;
  staticToken: string;
  staticQr: string;
  dynamicToken: string;
  dynamicQr: string;
  secondsLeft: number;
}

export default function EventDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const session = useSession();

  const [event, setEvent] = useState<VEvent | null>(null);
  const [regs, setRegs] = useState<Registration[]>([]);
  const [volunteers, setVolunteers] = useState<Volunteer[]>([]);
  const [disbursements, setDisbursements] = useState<AllowanceDisbursementItem[]>([]);
  const [qr, setQr] = useState<QrPack | null>(null);
  const [pick, setPick] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [previewItem, setPreviewItem] = useState<AllowanceDisbursementItem | null>(null);
  const [disburseNote, setDisburseNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const loadQr = useCallback(async () => {
    try {
      const data = await api<QrPack>(`/api/events/${id}/qrcode`);
      setQr(data);
    } catch {
      /* ignore */
    }
  }, [id]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [e, r, v, d] = await Promise.all([
        api<{ event: VEvent }>(`/api/events/${id}`),
        api<{ registrations: Registration[] }>(`/api/registrations?event_id=${id}`),
        api<{ volunteers: Volunteer[] }>(`/api/volunteers`),
        api<{ items: AllowanceDisbursementItem[] }>(`/api/events/${id}/disbursements`).catch(() => ({ items: [] })),
      ]);
      setEvent(e.event);
      setRegs(r.registrations);
      setVolunteers(v.volunteers);
      setDisbursements(d.items);
      await loadQr();
    } catch {
      setError('活动加载失败，请稍后重试。');
    } finally {
      setLoading(false);
    }
  }, [id, loadQr]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const t = setInterval(loadQr, 30000);
    return () => clearInterval(t);
  }, [loadQr]);

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  }

  async function act(fn: () => Promise<unknown>, msg: string) {
    try {
      await fn();
      notify(msg);
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : '操作失败');
    }
  }

  if (loading) return <div className="empty" style={{ marginTop: 40 }}>加载中…</div>;
  if (error) {
    return (
      <div className="panel state-panel">
        <p>{error}</p>
        <div className="actions">
          <button className="btn" onClick={load}>
            重试
          </button>
        </div>
      </div>
    );
  }
  if (!event) return <div className="empty" style={{ marginTop: 40 }}>未找到该活动。</div>;

  const approved = regs.filter((r) => r.status === 'approved').length;
  const pending = regs.filter((r) => r.status === 'pending').length;
  const occupied = approved + pending;
  const checkedIn = regs.filter((r) => r.checked_in_at).length;
  const full = event.capacity > 0 && occupied >= event.capacity;
  const registeredIds = new Set(regs.filter((r) => r.status !== 'cancelled' && r.status !== 'rejected').map((r) => r.volunteer_id));
  const available = volunteers.filter((v) => !registeredIds.has(v.id) && v.status !== 'blacklisted' && v.status !== 'inactive');

  const allowanceText =
    event.allowance_type === 'fixed'
      ? `${formatMoneyYuan(event.allowance_amount)} / 次`
      : event.allowance_type === 'hourly'
        ? `${formatMoneyYuan(event.allowance_amount)} / 时`
        : '无额外补贴';

  return (
    <>
      <div className="title-row">
        <div style={{ minWidth: 0 }}>
          <h1>{event.title}</h1>
          <div className="sub">
            {event.category} · {fmtDate(event.start_at)} {fmtTime(event.start_at)}–{fmtTime(event.end_at)} · {event.location ?? event.city ?? '地点待定'}
          </div>
        </div>
        <div className="actions">
          <Link href="/events" className="btn">
            返回
          </Link>
          <EventPill status={event.status} />
        </div>
      </div>

      {session?.role === 'admin' && event.status === 'pending_review' ? (
        <div className="panel" style={{ marginBottom: 16, borderColor: 'var(--warning)', display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <strong>待平台审核：</strong>
            <span style={{ fontSize: 13, color: 'var(--muted)' }}>通过后将立即对外开放报名。</span>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              className="input"
              style={{ width: 200 }}
              placeholder="驳回原因（驳回时必填）"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
            />
            <button
              className="btn primary btn-sm"
              onClick={() => act(() => api(`/api/events/${id}/review`, { method: 'POST', body: JSON.stringify({ decision: 'approve' }) }), '活动已审核通过并上线')}
            >
              通过上线
            </button>
            <button
              className="btn btn-sm"
              onClick={() =>
                act(
                  () => api(`/api/events/${id}/review`, { method: 'POST', body: JSON.stringify({ decision: 'reject', note: rejectReason }) }),
                  '已驳回该活动',
                )
              }
            >
              驳回
            </button>
          </div>
        </div>
      ) : null}

      <KpiStrip>
        <Kpi label="已报名" value={fmtNum(occupied)} caption={`名额 ${event.capacity ? fmtNum(event.capacity) : '不限'} · 含待审核`} />
        <Kpi label="已通过" value={fmtNum(approved)} caption={pending ? `待审核 ${pending}` : '无待审核'} />
        <Kpi label="已签到" value={fmtNum(checkedIn)} caption={approved ? `出席率 ${Math.round((checkedIn / Math.max(approved, 1)) * 100)}%` : '—'} />
        <Kpi
          label="参考补贴总额"
          value={event.allowance_budget > 0 ? formatMoneyYuan(event.allowance_budget) : '无补贴'}
          caption={`${allowanceText} · 组织者直接发放`}
        />
      </KpiStrip>

      <div className="split-2" style={{ marginTop: 'var(--gap)' }}>
        <Panel title="活动与打卡规则">
          <p style={{ fontSize: 13, lineHeight: 1.7, margin: 0 }}>{event.description ?? event.summary ?? '暂无说明。'}</p>
          {event.allowance_note ? (
            <div style={{ marginTop: 10, padding: 10, background: 'var(--raised)', borderRadius: 8, fontSize: 12, color: 'var(--muted)' }}>
              <strong style={{ color: 'var(--text)' }}>补贴说明：</strong>
              {event.allowance_note}
            </div>
          ) : null}
          {event.requirements && event.requirements !== '—' ? (
            <div style={{ marginTop: 10, padding: 10, background: 'var(--raised)', borderRadius: 8, fontSize: 12, color: 'var(--muted)' }}>
              <strong style={{ color: 'var(--text)' }}>参与要求：</strong>
              {event.requirements}
            </div>
          ) : null}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
            <span className="pill">{event.checkin_required ? '强制签到签退' : '非强制签到'}</span>
            <span className="pill">{event.geofence_enabled ? `电子围栏 ${event.checkin_radius_m}m` : '无围栏限制'}</span>
            {event.allowed_payout_methods?.map((m) => (
              <span key={m} className="pill">
                {payoutMethodLabel(m)}
              </span>
            ))}
          </div>
          {event.checkin_lat !== null && event.checkin_lng !== null ? (
            <div style={{ marginTop: 12 }}>
              <MapPicker
                lat={event.checkin_lat}
                lng={event.checkin_lng}
                radiusM={event.checkin_radius_m}
                onChange={() => {}}
                readonly
                height={180}
              />
            </div>
          ) : null}
          <div className="count-note" style={{ marginTop: 10 }}>
            组织者 {event.organizer ?? '—'} · 开始 {fmtDateTime(event.start_at)}
          </div>
        </Panel>

        <Panel title="添加报名与二维码" meta="扫码报名 & 现场签到">
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <select className="input" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="选择要报名的参与者" style={{ flex: 1 }} disabled={full}>
              <option value="">选择参与者…</option>
              {available.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                  {v.city ? ` · ${v.city}` : ''}
                </option>
              ))}
            </select>
            <button
              className="btn primary"
              disabled={!pick || full}
              onClick={() =>
                act(
                  () => api('/api/registrations', { method: 'POST', body: JSON.stringify({ event_id: id, volunteer_id: pick }) }),
                  '已添加报名',
                ).then(() => setPick(''))
              }
            >
              报名
            </button>
          </div>

          {qr ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10, marginTop: 10 }}>
              <div className="panel" style={{ padding: 10, textAlign: 'center' }}>
                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>活动报名码</div>
                <img src={qr.signupQr} alt="活动报名二维码" style={{ width: '100%', maxWidth: 130, margin: '0 auto' }} />
                <a href={qr.signupQr} download={`signup-${id}.png`} className="btn btn-sm" style={{ marginTop: 6 }}>
                  下载
                </a>
              </div>
              <div className="panel" style={{ padding: 10, textAlign: 'center' }}>
                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>打印静态签到码</div>
                <img src={qr.staticQr} alt="打印静态签到码" style={{ width: '100%', maxWidth: 130, margin: '0 auto' }} />
                <a href={qr.staticQr} download={`checkin-static-${id}.png`} className="btn btn-sm" style={{ marginTop: 6 }}>
                  下载打印
                </a>
              </div>
              <div className="panel" style={{ padding: 10, textAlign: 'center' }}>
                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>现场动态防伪码</div>
                <img src={qr.dynamicQr} alt="动态签到二维码" style={{ width: '100%', maxWidth: 130, margin: '0 auto' }} />
                <button type="button" className="btn btn-sm" style={{ marginTop: 6 }} onClick={loadQr}>
                  刷新 ({qr.secondsLeft}s)
                </button>
              </div>
            </div>
          ) : null}
        </Panel>
      </div>

      <Panel
        title="报名与考勤名单"
        meta={`${regs.length} 人`}
        className="section"
        action={
          !event.checkin_required ? (
            <button
              className="btn btn-sm"
              onClick={() => act(() => api(`/api/events/${id}/batch-confirm-attendance`, { method: 'POST' }), '已批量确认出勤时长')}
            >
              批量确认出勤时长
            </button>
          ) : undefined
        }
      >
        {regs.length === 0 ? (
          <div className="empty">暂无报名。可在上方为参与者报名。</div>
        ) : (
          <div className="table-wrap">
            <table className="t-event-regs t-cards" aria-label="报名名单">
              <thead>
                <tr>
                  <th>参与者</th>
                  <th>约定接收方式</th>
                  <th>状态</th>
                  <th>签到</th>
                  <th>签退</th>
                  <th className="n">时长</th>
                  <th aria-label="操作" />
                </tr>
              </thead>
              <tbody>
                {regs.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/volunteers/${r.volunteer_id}`} style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'inherit' }}>
                        <Avatar name={r.volunteer_name ?? '?'} size="sm" />
                        <span>
                          <span style={{ display: 'block', fontWeight: 500 }}>{r.volunteer_name}</span>
                          <span className="sub" style={{ fontSize: 12, color: 'var(--muted)' }}>
                            {r.volunteer_city ?? '—'}
                          </span>
                        </span>
                      </Link>
                    </td>
                    <td style={{ fontSize: 12 }}>{payoutMethodLabel(r.payout_method)}</td>
                    <td>
                      <RegPill status={r.status} />
                      {r.no_show ? <span className="pill neg" style={{ marginLeft: 4 }}>已标记爽约</span> : null}
                    </td>
                    <td style={{ fontSize: 12 }}>
                      {r.checked_in_at ? (
                        <>
                          {fmtTime(r.checked_in_at)}
                          {r.checkin_method ? <span className="sub" style={{ display: 'block', fontSize: 11 }}>{r.checkin_method}</span> : null}
                        </>
                      ) : (
                        <span style={{ color: 'var(--faint)' }}>—</span>
                      )}
                    </td>
                    <td style={{ fontSize: 12 }}>{r.checked_out_at ? fmtTime(r.checked_out_at) : <span style={{ color: 'var(--faint)' }}>—</span>}</td>
                    <td className="n num" style={{ whiteSpace: 'nowrap' }}>
                      {r.hours ? (
                        <>
                          {fmtHours(r.hours)}
                          <small style={{ color: 'var(--muted)' }}> 时</small>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="n" style={{ whiteSpace: 'nowrap' }}>
                      {r.status === 'pending' ? (
                        <>
                          <button
                            className="btn ghost btn-sm"
                            onClick={async () => {
                              try {
                                const res = await api<{ auto_rejected_conflicts?: number }>(`/api/registrations/${r.id}`, {
                                  method: 'PATCH',
                                  body: JSON.stringify({ status: 'approved' }),
                                });
                                notify(
                                  res.auto_rejected_conflicts
                                    ? `已通过（并自动作废 ${res.auto_rejected_conflicts} 个冲突待审报名）`
                                    : '已通过',
                                );
                                await load();
                              } catch (err) {
                                notify(err instanceof Error ? err.message : '操作失败');
                              }
                            }}
                          >
                            通过
                          </button>
                          <button
                            className="btn ghost btn-sm"
                            onClick={() => act(() => api(`/api/registrations/${r.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'rejected' }) }), '已拒绝')}
                          >
                            拒绝
                          </button>
                        </>
                      ) : null}
                      {r.status === 'approved' || r.checked_in_at ? (
                        !r.checked_in_at ? (
                          <>
                            <button className="btn ghost btn-sm" onClick={() => act(() => api(`/api/registrations/${r.id}/checkin`, { method: 'POST' }), '已签到')}>
                              <Icon name="check" /> 补签
                            </button>
                            <button
                              className="btn ghost btn-sm"
                              onClick={() =>
                                act(
                                  () =>
                                    api(`/api/registrations/${r.id}/no-show`, {
                                      method: 'POST',
                                      body: JSON.stringify({ no_show: !r.no_show }),
                                    }),
                                  r.no_show ? '已撤销爽约' : '已标记爽约',
                                )
                              }
                            >
                              {r.no_show ? '撤销爽约' : '标记爽约'}
                            </button>
                          </>
                        ) : !r.checked_out_at ? (
                          <button className="btn ghost btn-sm" onClick={() => act(() => api(`/api/registrations/${r.id}/checkout`, { method: 'POST' }), '已签退')}>
                            <Icon name="clock" /> 签退
                          </button>
                        ) : (
                          <span style={{ color: 'var(--positive)', fontSize: 12 }}>
                            <Icon name="checkCircle" /> 完成
                          </span>
                        )
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel
        title="出勤与补贴核对清单（组织者直接转账）"
        meta="平台零账户、零归集、零冻结：请组织者直接扫描参与者个人收款码或现金发放后标记"
        className="section"
        action={
          disbursements.some((d) => d.status === 'pending') ? (
            <button
              className="btn primary btn-sm"
              onClick={() =>
                act(() => api(`/api/events/${id}/disbursements`, { method: 'POST', body: JSON.stringify({ batch: true }) }), '已批量标记为已直接发放')
              }
            >
              全部标记已直接发放
            </button>
          ) : undefined
        }
      >
        {disbursements.length === 0 ? (
          <div className="empty">暂无已完结打卡的出勤记录。参与者完成签到签退（或免打卡批量核时）后将出现在此清单中。</div>
        ) : (
          <div className="table-wrap">
            <table className="t-cards" aria-label="出勤与补贴核对清单">
              <thead>
                <tr>
                  <th>参与者</th>
                  <th className="n">出勤时长</th>
                  <th>接收方式</th>
                  <th>个人收款码 / 账号</th>
                  <th className="n">参考补贴</th>
                  <th>双端核对状态</th>
                  <th aria-label="操作" />
                </tr>
              </thead>
              <tbody>
                {disbursements.map((item) => (
                  <tr key={item.registration_id}>
                    <td style={{ fontWeight: 500 }}>{item.volunteer_name}</td>
                    <td className="n num">{fmtHours(item.hours)} 时</td>
                    <td style={{ fontSize: 12 }}>{payoutMethodLabel(item.channel)}</td>
                    <td style={{ fontSize: 12 }}>
                      {item.channel === 'cash' ? (
                        <span style={{ color: 'var(--muted)' }}>线下现金当面发放</span>
                      ) : (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          {item.qr_image_url ? (
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => {
                                setDisburseNote(item.disburse_note ?? '');
                                setPreviewItem(item);
                              }}
                            >
                              查看收款码
                            </button>
                          ) : null}
                          <span className="mono">{item.account_no ? `${item.account_name ?? ''} (${item.account_no})` : item.qr_image_url ? item.account_name ?? '已传码' : '未绑定收款信息'}</span>
                        </div>
                      )}
                    </td>
                    <td className="n num">{item.amount > 0 ? formatMoneyYuan(item.amount) : '无补贴'}</td>
                    <td>
                      <DisbursementPill status={item.status} />
                      {item.volunteer_feedback ? (
                        <div style={{ fontSize: 11, color: 'var(--negative)', marginTop: 3 }}>异议：{item.volunteer_feedback}</div>
                      ) : item.disburse_note ? (
                        <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3 }}>{item.disburse_note}</div>
                      ) : null}
                    </td>
                    <td className="n" style={{ whiteSpace: 'nowrap' }}>
                      {item.status === 'pending' || item.status === 'disputed' ? (
                        <button
                          className="btn primary btn-sm"
                          onClick={() =>
                            act(
                              () =>
                                api(`/api/events/${id}/disbursements`, {
                                  method: 'POST',
                                  body: JSON.stringify({
                                    registration_id: item.registration_id,
                                    note: '组织者已扫码直接转账/现场发放',
                                  }),
                                }),
                              '已标记为已直接发放',
                            )
                          }
                        >
                          标记已直付
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {previewItem ? (
        <Dialog title={`扫码直接转账给 ${previewItem.volunteer_name}`} onClose={() => setPreviewItem(null)} width={440}>
          <div style={{ display: 'grid', gap: 12, textAlign: 'center' }}>
            <div className="count-note">
              请使用组织者本人的{previewItem.channel === 'wechat' ? '微信' : '支付宝'}扫描下方个人收款码直接转账
              {previewItem.amount > 0 ? `（参考金额 ${formatMoneyYuan(previewItem.amount)}）` : ''}。平台不经手任何资金。
            </div>
            {previewItem.qr_image_url ? (
              <img
                src={previewItem.qr_image_url}
                alt="参与者个人收款码"
                style={{ width: 220, height: 220, objectFit: 'contain', margin: '0 auto', border: '1px solid var(--border)', borderRadius: 8 }}
              />
            ) : null}
            <div style={{ fontSize: 13 }}>
              收款人：{previewItem.account_name ?? previewItem.volunteer_name} · 账号：{previewItem.account_no || '详见二维码'}
            </div>
            <input
              className="input"
              placeholder="可选：填写转账备注（如 微信转账后四位/时间）"
              value={disburseNote}
              onChange={(e) => setDisburseNote(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={() => setPreviewItem(null)}>
                关闭
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={async () => {
                  await act(
                    () =>
                      api(`/api/events/${id}/disbursements`, {
                        method: 'POST',
                        body: JSON.stringify({
                          registration_id: previewItem.registration_id,
                          note: disburseNote.trim() || '组织者扫码直付',
                        }),
                      }),
                    '已标记为已直接发放',
                  );
                  setPreviewItem(null);
                }}
              >
                转账完成，标记已直付
              </button>
            </div>
          </div>
        </Dialog>
      ) : null}

      <Toast message={toast} />
    </>
  );
}
