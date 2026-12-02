'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { fmtDate, fmtTime, fmtHours } from '@/lib/format';
import { formatMoneyYuan, payoutMethodLabel } from '@/lib/event-utils';
import { buildMapNavigationLinks } from '@/lib/nav-links';
import type { Registration, UserNotification, VolunteerPayoutAccount } from '@/lib/types';
import { DisbursementPill, RegPill } from './Pill';
import { Dialog } from './Dialog';
import { QrCheckinScanner } from './QrCheckinScanner';
import { KycCard } from './KycCard';
import { Toast } from './Toast';

export function PortalMyInteractive({ registrations }: { registrations: Registration[] }) {
  const router = useRouter();

  const [scanTarget, setScanTarget] = useState<{ mode: 'checkin' | 'checkout'; reg: Registration } | null>(null);
  const [accounts, setAccounts] = useState<VolunteerPayoutAccount[]>([]);
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [reminderHours, setReminderHours] = useState(24);

  const [channel, setChannel] = useState<'wechat' | 'alipay'>('wechat');
  const [accountNo, setAccountNo] = useState('');
  const [accountName, setAccountName] = useState('');
  const [qrImageUrl, setQrImageUrl] = useState('');
  const [savingAcc, setSavingAcc] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  }

  const loadPayoutAccounts = useCallback(async () => {
    try {
      const data = await api<{ accounts: VolunteerPayoutAccount[] }>('/api/portal/payout-accounts');
      setAccounts(data.accounts);
    } catch {
      /* ignore */
    }
  }, []);

  const loadNotifications = useCallback(async () => {
    try {
      const data = await api<{ notifications: UserNotification[]; reminder_hours_before: number }>('/api/portal/notifications');
      setNotifications(data.notifications);
      setReminderHours(data.reminder_hours_before);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    loadPayoutAccounts();
    loadNotifications();
  }, [loadPayoutAccounts, loadNotifications]);

  async function saveReminderHours(hrs: number) {
    setReminderHours(hrs);
    try {
      await api('/api/portal/notifications', {
        method: 'POST',
        body: JSON.stringify({ reminder_hours_before: hrs }),
      });
      notify(hrs > 0 ? `已设置提前 ${hrs} 小时行前提醒` : '已关闭行前自动提醒');
      loadNotifications();
    } catch (e) {
      notify(e instanceof Error ? e.message : '设置失败');
    }
  }

  async function markAllRead() {
    await api('/api/portal/notifications', {
      method: 'POST',
      body: JSON.stringify({ mark_all_read: true }),
    });
    loadNotifications();
  }

  async function savePersonalAccount(e: React.FormEvent) {
    e.preventDefault();
    setSavingAcc(true);
    try {
      await api('/api/portal/payout-accounts', {
        method: 'POST',
        body: JSON.stringify({
          channel,
          account_no: accountNo,
          account_name: accountName,
          qr_image_url: qrImageUrl || null,
        }),
      });
      notify('已保存个人收款方式');
      setAccountNo('');
      setQrImageUrl('');
      await loadPayoutAccounts();
    } catch (err) {
      notify(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSavingAcc(false);
    }
  }

  async function confirmDisbursement(disbursementId: string, decision: 'confirmed' | 'disputed') {
    let feedback: string | undefined;
    if (decision === 'disputed') {
      const input = prompt('请说明具体情况（如未收到转账或金额有误）：');
      if (!input || !input.trim()) return;
      feedback = input.trim();
    }
    try {
      await api(`/api/portal/disbursements/${disbursementId}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ decision, feedback }),
      });
      notify(decision === 'confirmed' ? '已确认收到补贴' : '已提交异议反馈给组织者');
      router.refresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : '操作失败');
    }
  }

  async function cancelReg(regId: string) {
    if (!confirm('确定取消这次报名？取消后如需参加需重新报名。')) return;
    try {
      await api('/api/portal/cancel-registration', {
        method: 'POST',
        body: JSON.stringify({ registration_id: regId }),
      });
      notify('已取消报名');
      router.refresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : '取消失败');
    }
  }

  function handleQrUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 150_000) {
      notify('收款码图片请控制在 150KB 以内');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setQrImageUrl(reader.result);
    };
    reader.readAsDataURL(file);
  }

  const canCancel = (r: Registration) => (r.status === 'pending' || r.status === 'approved') && !r.checked_in_at;
  const unreadCount = notifications.filter((n) => !n.read_at).length;

  return (
    <>
      <div style={{ marginTop: 16 }}>
        <KycCard onVerified={() => router.refresh()} />
      </div>

      {/* 活动行前提醒中心 */}
      <section className="panel section" style={{ marginTop: 16 }}>
        <header style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 12 }}>
          <div>
            <h2 style={{ fontSize: 15, margin: 0 }}>
              行前提醒中心 {unreadCount > 0 ? <span className="pill warn" style={{ marginLeft: 6 }}>{unreadCount} 条未读</span> : null}
            </h2>
            <span className="meta">已通过报名的活动将按你的设置自动生成行前提醒；也可在下方导出日历闹钟</span>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <select
              className="input"
              style={{ width: 150, height: 30, fontSize: 12 }}
              value={reminderHours}
              onChange={(e) => saveReminderHours(Number(e.target.value))}
              aria-label="提前提醒时间"
            >
              <option value={0}>关闭站内提醒</option>
              <option value={1}>提前 1 小时提醒</option>
              <option value={2}>提前 2 小时提醒</option>
              <option value={12}>提前 12 小时提醒</option>
              <option value={24}>提前 24 小时提醒</option>
              <option value={48}>提前 48 小时提醒</option>
            </select>
            {unreadCount > 0 ? (
              <button type="button" className="btn btn-sm" onClick={markAllRead}>
                全部已读
              </button>
            ) : null}
          </div>
        </header>
        {notifications.length === 0 ? (
          <div className="count-note">暂无临近活动提醒。</div>
        ) : (
          <div style={{ display: 'grid', gap: 8 }}>
            {notifications.slice(0, 5).map((n) => (
              <div
                key={n.id}
                className="panel"
                style={{
                  padding: 10,
                  background: n.read_at ? 'var(--surface)' : 'var(--raised)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{n.title}</div>
                  <div className="count-note">{n.body}</div>
                </div>
                {n.event_id ? (
                  <Link href={`/portal/events/${n.event_id}`} className="btn btn-sm">
                    查看活动 / 导航
                  </Link>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="panel section" style={{ marginTop: 16, padding: 0, overflow: 'hidden' }}>
        <header style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)' }}>
          <h2 style={{ fontSize: 15, margin: 0 }}>我的报名、导航与考勤核对</h2>
        </header>
        {registrations.length === 0 ? (
          <div className="empty" style={{ margin: 16 }}>
            暂无报名。<Link href="/portal/events" style={{ color: 'var(--accent)' }}>去活动大厅看看</Link>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="t-portal-regs t-cards" aria-label="我的报名">
              <thead>
                <tr>
                  <th>活动与导航</th>
                  <th>时间</th>
                  <th>约定方式</th>
                  <th>状态 / 打卡</th>
                  <th className="n">时长</th>
                  <th>直付补贴核对</th>
                  <th aria-label="操作" />
                </tr>
              </thead>
              <tbody>
                {registrations.map((r) => {
                  const navLinks = buildMapNavigationLinks({
                    lat: r.event_checkin_lat ?? null,
                    lng: r.event_checkin_lng ?? null,
                    location: r.event_location ?? null,
                    city: r.event_city ?? null,
                    title: r.event_title,
                  });
                  return (
                    <tr key={r.id}>
                      <td style={{ fontWeight: 500 }}>
                        <Link href={`/portal/events/${r.event_id}`}>{r.event_title}</Link>
                        {r.event_location ? (
                          <span className="sub" style={{ display: 'block', fontSize: 12, color: 'var(--muted)' }}>
                            {r.event_location}
                          </span>
                        ) : null}
                        {r.status === 'approved' ? (
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                            <a href={navLinks[0].url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11, color: 'var(--accent)' }}>
                              高德导航
                            </a>
                            <a href={navLinks[1].url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11, color: 'var(--accent)' }}>
                              百度导航
                            </a>
                            <a href={`/api/events/${r.event_id}/ics`} style={{ fontSize: 11, color: 'var(--accent)' }}>
                              加入日历
                            </a>
                          </div>
                        ) : null}
                      </td>
                      <td style={{ whiteSpace: 'nowrap', fontSize: 12 }}>
                        {r.event_start_at ? `${fmtDate(r.event_start_at)} ${fmtTime(r.event_start_at)}` : '—'}
                      </td>
                      <td style={{ fontSize: 12 }}>{payoutMethodLabel(r.payout_method)}</td>
                      <td>
                        {r.checked_out_at ? (
                          <span className="pill pos">已签退完成</span>
                        ) : r.checked_in_at ? (
                          <span className="pill pos">已签到</span>
                        ) : (
                          <RegPill status={r.status} />
                        )}
                        {r.no_show ? <span className="pill neg" style={{ marginLeft: 4 }}>爽约记录</span> : null}
                        {r.reject_reason ? (
                          <div style={{ fontSize: 11, color: 'var(--negative)', marginTop: 3 }}>{r.reject_reason}</div>
                        ) : null}
                      </td>
                      <td className="n num">{r.hours ? `${fmtHours(r.hours)} 时` : '—'}</td>
                      <td style={{ fontSize: 12 }}>
                        {r.disbursement_status ? (
                          <div style={{ display: 'grid', gap: 4 }}>
                            <DisbursementPill status={r.disbursement_status} />
                            {r.disbursement_amount ? (
                              <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                                参考 {formatMoneyYuan(r.disbursement_amount)}
                                {r.disburse_note ? ` · ${r.disburse_note}` : ''}
                              </span>
                            ) : null}
                            {r.disbursement_status === 'disbursed' && r.disbursement_id ? (
                              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                                <button
                                  type="button"
                                  className="btn btn-sm primary"
                                  onClick={() => confirmDisbursement(r.disbursement_id!, 'confirmed')}
                                >
                                  确认已收到
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  onClick={() => confirmDisbursement(r.disbursement_id!, 'disputed')}
                                >
                                  反馈未收到
                                </button>
                              </div>
                            ) : null}
                            {r.volunteer_feedback ? (
                              <span style={{ fontSize: 11, color: 'var(--negative)' }}>我的反馈：{r.volunteer_feedback}</span>
                            ) : null}
                          </div>
                        ) : (
                          <span style={{ color: 'var(--faint)' }}>—</span>
                        )}
                      </td>
                      <td className="n" style={{ whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                          {r.status === 'approved' && !r.checked_in_at ? (
                            <button
                              type="button"
                              className="btn primary btn-sm"
                              onClick={() => setScanTarget({ mode: 'checkin', reg: r })}
                            >
                              定位/扫码签到
                            </button>
                          ) : null}
                          {r.status === 'approved' && r.checked_in_at && !r.checked_out_at ? (
                            <button
                              type="button"
                              className="btn primary btn-sm"
                              onClick={() => setScanTarget({ mode: 'checkout', reg: r })}
                            >
                              定位/扫码签退
                            </button>
                          ) : null}
                          {canCancel(r) ? (
                            <button type="button" className="btn btn-sm" onClick={() => cancelReg(r.id)}>
                              取消报名
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section id="payout" className="panel section" style={{ marginTop: 16 }}>
        <header style={{ marginBottom: 12 }}>
          <h2 style={{ fontSize: 15, margin: 0 }}>个人收款码 / 账号登记（仅用于组织者直接转账）</h2>
          <span className="meta">平台零账户、零归集、零代发；上传的收款码仅展示给所报名活动的组织者用于直接扫码发放补贴</span>
        </header>

        <div className="split-2">
          <div>
            <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>已登记收款方式</div>
            {accounts.length === 0 ? (
              <div className="count-note" style={{ marginBottom: 12 }}>暂未登记微信或支付宝个人收款码/账号。</div>
            ) : (
              <div style={{ display: 'grid', gap: 10 }}>
                {accounts.map((acc) => (
                  <div key={acc.id} className="panel" style={{ padding: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      {acc.qr_image_url ? (
                        <img
                          src={acc.qr_image_url}
                          alt="个人收款码"
                          style={{ width: 48, height: 48, objectFit: 'contain', borderRadius: 4, border: '1px solid var(--border)' }}
                        />
                      ) : null}
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 13 }}>
                          {acc.channel === 'wechat' ? '微信' : '支付宝'} · {acc.account_name}
                        </div>
                        <div className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>
                          {acc.account_no || '已上传个人收款码图片'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={async () => {
                        await api(`/api/portal/payout-accounts?id=${acc.id}`, { method: 'DELETE' });
                        notify('已删除');
                        loadPayoutAccounts();
                      }}
                    >
                      删除
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <form onSubmit={savePersonalAccount} style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
            <div style={{ fontWeight: 600, fontSize: 13 }}>上传个人收款码 / 填写账号</div>
            <div className="field">
              <label htmlFor="pa-ch">收款渠道</label>
              <select id="pa-ch" className="input" value={channel} onChange={(e) => setChannel(e.target.value as 'wechat' | 'alipay')}>
                <option value="wechat">微信</option>
                <option value="alipay">支付宝</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="pa-name">实名 / 微信或支付宝昵称 *</label>
              <input id="pa-name" className="input" value={accountName} onChange={(e) => setAccountName(e.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="pa-no">{channel === 'wechat' ? '微信号 / 手机号（若已传码可不填）' : '支付宝账号（若已传码可不填）'}</label>
              <input id="pa-no" className="input" value={accountNo} onChange={(e) => setAccountNo(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="pa-qr">上传个人收款二维码图片（推荐，&lt;150KB）</label>
              <input id="pa-qr" className="input" type="file" accept="image/*" onChange={handleQrUpload} />
            </div>
            <button type="submit" className="btn primary" disabled={savingAcc}>
              {savingAcc ? '保存中…' : '保存个人收款方式'}
            </button>
          </form>
        </div>
      </section>

      {scanTarget ? (
        <Dialog
          title={scanTarget.mode === 'checkin' ? '现场签到' : '现场签退'}
          onClose={() => setScanTarget(null)}
          width={520}
        >
          <QrCheckinScanner
            mode={scanTarget.mode}
            registrationId={scanTarget.reg.id}
            eventTitle={scanTarget.reg.event_title ?? '活动'}
            checkinRequired={scanTarget.reg.event_checkin_required !== 0}
            geofenceEnabled={scanTarget.reg.event_geofence_enabled === 1}
            eventLat={scanTarget.reg.event_checkin_lat ?? null}
            eventLng={scanTarget.reg.event_checkin_lng ?? null}
            radiusM={scanTarget.reg.event_checkin_radius_m ?? 200}
            onClose={() => setScanTarget(null)}
            onSuccess={(msg) => {
              setScanTarget(null);
              notify(msg);
              router.refresh();
            }}
          />
        </Dialog>
      ) : null}

      <Toast message={toast} />
    </>
  );
}
