/**
 * 轻量端到端 smoke 测试（Node 内置 test + fetch，无额外依赖）。
 *
 * 用法：
 *   VMS_DB_PATH=/tmp/vms-smoke.sqlite npm run start -- -p 3104 -H 127.0.0.1
 *   BASE_URL=http://127.0.0.1:3104 npm test
 *
 * 默认连接 http://127.0.0.1:3104。每次运行使用唯一后缀创建数据并在结束时清理，
 * 因此既可在干净数据库上重复运行，也可在已有数据的开发库上运行。
 */
import test from 'node:test';
import assert from 'node:assert/strict';

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:3104').replace(/\/$/, '');
const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const iso = (days, hour = 9) => {
  const d = new Date(Date.now() + days * 86400000);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};
const today = new Date().toISOString().slice(0, 10);

class Client {
  constructor() {
    this.cookie = '';
  }

  async req(path, { method = 'GET', body, raw } = {}) {
    const headers = {};
    if (this.cookie) headers.cookie = this.cookie;
    if (body !== undefined || raw !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(BASE + path, {
      method,
      headers,
      body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined,
      redirect: 'manual',
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) this.cookie = setCookie.split(';')[0];
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* non-JSON page */
    }
    return { status: res.status, json, text, location: res.headers.get('location') };
  }

  login(email, password) {
    return this.req('/api/auth/login', { method: 'POST', body: { email, password } });
  }
}

const admin = new Client();
const organizer = new Client();
const volunteer = new Client();
const state = {};

test('志愿者管理系统 smoke', async (t) => {
  try {
    await t.test('登录与受保护路由', async () => {
      const cases = [
        [admin, 'admin@vms.local', 'admin123', 'admin'],
        [organizer, 'organizer@vms.local', 'organizer123', 'organizer'],
        [volunteer, 'volunteer@vms.local', 'volunteer123', 'volunteer'],
      ];
      for (const [client, email, password, role] of cases) {
        const res = await client.login(email, password);
        assert.equal(res.status, 200, `login ${email}: ${res.text}`);
        assert.equal(res.json?.session?.role, role);
        assert.match(client.cookie, /^vms_session=/);
      }

      const bad = await new Client().login('admin@vms.local', 'wrong-password');
      assert.equal(bad.status, 401);

      const anon = new Client();
      let res = await anon.req('/dashboard');
      assert.equal(res.status, 307);
      assert.match(res.location ?? '', /\/login$/);

      res = await volunteer.req('/dashboard');
      assert.equal(res.status, 307);
      assert.match(res.location ?? '', /\/portal$/);

      res = await anon.req('/portal/my');
      assert.equal(res.status, 307);
      assert.match(res.location ?? '', /\/login(\?next=.*)?$/);

      res = await anon.req('/api/auth/me');
      assert.equal(res.status, 200);
      assert.equal(res.json?.session, null);
    });

    await t.test('RBAC：志愿者不能调用管理接口', async () => {
      let res = await volunteer.req('/api/volunteers', { method: 'POST', body: { name: '越权' } });
      assert.equal(res.status, 403);

      res = await volunteer.req('/api/events', { method: 'POST', body: { title: '越权', start_at: iso(1), end_at: iso(1, 12) } });
      assert.equal(res.status, 403);

      res = await volunteer.req('/api/stats');
      assert.equal(res.status, 403);

      res = await volunteer.req('/api/settings');
      assert.equal(res.status, 403);

      res = await volunteer.req('/api/registrations', { method: 'POST', body: { event_id: 'x', volunteer_id: 'y' } });
      assert.equal(res.status, 403);

      res = await volunteer.req('/api/announcements', { method: 'POST', body: { title: 'x', body: 'y' } });
      assert.equal(res.status, 403);
    });

    await t.test('志愿者 CRUD、搜索与非法输入', async () => {
      const name = `Smoke志愿者${RUN}`;
      let res = await admin.req('/api/volunteers', {
        method: 'POST',
        body: { name, phone: '13100000000', city: '北京', skills: ['急救', '摄影'], status: 'active' },
      });
      assert.equal(res.status, 201, res.text);
      state.volunteerA = res.json.id;

      res = await admin.req(`/api/volunteers/${state.volunteerA}`);
      assert.equal(res.status, 200);
      assert.equal(res.json.name, name);
      assert.deepEqual(res.json.skills, ['急救', '摄影']);

      res = await admin.req(`/api/volunteers/${state.volunteerA}`, { method: 'PATCH', body: { city: '上海', note: 'smoke' } });
      assert.equal(res.status, 200);
      res = await admin.req(`/api/volunteers/${state.volunteerA}`);
      assert.equal(res.json.city, '上海');

      res = await admin.req(`/api/volunteers?q=${encodeURIComponent(name)}`);
      assert.equal(res.status, 200);
      assert.equal(res.json.volunteers.length, 1);

      res = await admin.req('/api/volunteers', { method: 'POST', body: { name: '   ' } });
      assert.equal(res.status, 400);

      res = await admin.req('/api/volunteers', { method: 'POST', raw: '{bad json' });
      assert.equal(res.status, 400, 'malformed JSON should be 400');

      res = await volunteer.req(`/api/volunteers/${state.volunteerA}`);
      assert.equal(res.status, 403);

      const own = (await volunteer.req('/api/volunteers')).json.volunteers;
      assert.equal(own.length, 1, 'volunteer list is scoped to own profile');
      res = await volunteer.req(`/api/volunteers/${own[0].id}`, { method: 'PATCH', body: { status: 'blacklisted' } });
      assert.equal(res.status, 403, 'volunteers cannot change their own status');
      res = await volunteer.req(`/api/volunteers/${own[0].id}`, { method: 'PATCH', body: { city: '上海' } });
      assert.equal(res.status, 200, 'volunteers can edit their own profile');
      const after = (await volunteer.req('/api/volunteers')).json.volunteers[0];
      assert.equal(after.city, '上海');
      assert.notEqual(after.status, 'blacklisted');

      res = await admin.req('/api/volunteers', { method: 'POST', body: { name: `Smoke志愿者B${RUN}` } });
      state.volunteerB = res.json.id;
    });

    await t.test('活动 CRUD 与时间/名额校验', async () => {
      let res = await admin.req('/api/events', {
        method: 'POST',
        body: {
          title: `Smoke活动${RUN}`,
          category: '社区服务',
          location: '测试地点',
          start_at: iso(3),
          end_at: iso(3, 13),
          capacity: 1,
          status: 'open',
        },
      });
      assert.equal(res.status, 201, res.text);
      state.eventCap1 = res.json.id;

      res = await admin.req(`/api/events/${state.eventCap1}`);
      assert.equal(res.status, 200);
      assert.equal(res.json.event.capacity, 1);

      res = await admin.req(`/api/events/${state.eventCap1}`, { method: 'PATCH', body: { location: '新地点' } });
      assert.equal(res.status, 200);
      res = await admin.req(`/api/events/${state.eventCap1}`);
      assert.equal(res.json.event.location, '新地点');

      res = await admin.req('/api/events', { method: 'POST', body: { title: ' ', start_at: iso(1), end_at: iso(1, 12) } });
      assert.equal(res.status, 400);
      res = await admin.req('/api/events', { method: 'POST', body: { title: '缺时间' } });
      assert.equal(res.status, 400);
      res = await admin.req('/api/events', { method: 'POST', body: { title: '倒序', start_at: iso(2), end_at: iso(1) } });
      assert.equal(res.status, 400, 'end before start should be 400');
      res = await admin.req('/api/events', { method: 'POST', body: { title: '负名额', start_at: iso(1), end_at: iso(1, 12), capacity: -1 } });
      assert.equal(res.status, 400, 'negative capacity should be 400');
      res = await admin.req('/api/events', { method: 'POST', body: { title: '坏状态', start_at: iso(1), end_at: iso(1, 12), status: 'bogus' } });
      assert.equal(res.status, 400);

      res = await admin.req('/api/events?q=' + encodeURIComponent(`Smoke活动${RUN}`));
      assert.equal(res.status, 200);
      assert.equal(res.json.events.length, 1);

      res = await admin.req('/api/events', {
        method: 'POST',
        body: { title: `Smoke活动二${RUN}`, category: '环保', start_at: iso(4), end_at: iso(4, 12), capacity: 3, status: 'open' },
      });
      assert.equal(res.status, 201);
      state.eventCap3 = res.json.id;

      res = await admin.req('/api/events', {
        method: 'POST',
        body: { title: `Smoke容量活动${RUN}`, category: '环保', start_at: iso(5), end_at: iso(5, 12), capacity: 1, status: 'open' },
      });
      assert.equal(res.status, 201);
      state.eventCap1b = res.json.id;
    });

    await t.test('报名：容量上限、重复报名、状态校验', async () => {
      let res = await admin.req('/api/registrations', {
        method: 'POST',
        body: { event_id: state.eventCap1, volunteer_id: state.volunteerA },
      });
      assert.equal(res.status, 201, res.text);
      state.regA = res.json.id;

      res = await admin.req('/api/registrations', {
        method: 'POST',
        body: { event_id: state.eventCap1, volunteer_id: state.volunteerA },
      });
      assert.equal(res.status, 409, 'duplicate registration should be 409');

      res = await admin.req('/api/registrations', {
        method: 'POST',
        body: { event_id: state.eventCap1, volunteer_id: state.volunteerB },
      });
      assert.equal(res.status, 409, 'capacity full should be 409');

      res = await admin.req('/api/registrations', {
        method: 'POST',
        body: { event_id: state.eventCap1, volunteer_id: state.volunteerB, status: 'bogus' },
      });
      assert.equal(res.status, 400, 'invalid registration status should be 400');

      // 容量竞态：拒绝后空出的名额被他人占用，旧报名不能越权改回通过
      res = await admin.req('/api/registrations', {
        method: 'POST',
        body: { event_id: state.eventCap1b, volunteer_id: state.volunteerB },
      });
      assert.equal(res.status, 201, res.text);
      const rejectedReg = res.json.id;
      res = await admin.req(`/api/registrations/${rejectedReg}`, { method: 'PATCH', body: { status: 'rejected' } });
      assert.equal(res.status, 200);

      res = await admin.req('/api/registrations', {
        method: 'POST',
        body: { event_id: state.eventCap1b, volunteer_id: state.volunteerA },
      });
      assert.equal(res.status, 201, res.text);

      res = await admin.req(`/api/registrations/${rejectedReg}`, { method: 'PATCH', body: { status: 'approved' } });
      assert.equal(res.status, 409, 'approving beyond capacity should be 409');

      res = await admin.req(`/api/registrations/${rejectedReg}/checkin`, { method: 'POST' });
      assert.equal(res.status, 409, 'rejected registration cannot check in');

      res = await admin.req(`/api/registrations/${state.regA}`, { method: 'PATCH', body: { status: 'bogus' } });
      assert.equal(res.status, 400, 'invalid PATCH status should be 400');
    });

    await t.test('门户自助注册、报名、我的空间与取消', async () => {
      const email = `smoke-${RUN}@example.com`;
      const portal = new Client();
      state.portal = portal;

      let res = await portal.req('/api/portal/register', {
        method: 'POST',
        body: { name: `Smoke门户${RUN}`, email, password: 'secret123', city: '北京' },
      });
      assert.equal(res.status, 200, res.text);
      assert.match(portal.cookie, /^vms_session=/);

      res = await portal.req('/api/portal/register', { method: 'POST', body: { name: '重复', email, password: 'secret123' } });
      assert.equal(res.status, 409);
      res = await portal.req('/api/portal/register', { method: 'POST', body: { name: '短密码', email: `x-${RUN}@example.com`, password: '123' } });
      assert.equal(res.status, 400);
      res = await portal.req('/api/portal/register', { method: 'POST', body: { name: '坏邮箱', email: 'not-an-email', password: 'secret123' } });
      assert.equal(res.status, 400);

      res = await portal.req('/portal/my');
      assert.equal(res.status, 200);
      assert.match(res.text, /我的空间/);

      res = await portal.req('/api/portal/signup-event', { method: 'POST', body: { event_id: state.eventCap1 } });
      assert.equal(res.status, 409, 'full event signup should be 409');
      assert.match(res.json.error, /名额/);

      res = await portal.req('/api/portal/signup-event', { method: 'POST', body: { event_id: state.eventCap3 } });
      assert.equal(res.status, 201, res.text);
      state.portalReg = res.json.id;
      res = await portal.req('/api/portal/signup-event', { method: 'POST', body: { event_id: state.eventCap3 } });
      assert.equal(res.status, 409, 'duplicate portal signup should be 409');

      res = await portal.req('/api/portal/cancel-registration', { method: 'POST', body: { registration_id: state.regA } });
      assert.equal(res.status, 403, 'cannot cancel another volunteer registration');
      res = await portal.req('/api/portal/cancel-registration', { method: 'POST', body: { registration_id: state.portalReg } });
      assert.equal(res.status, 200);
      res = await portal.req('/api/portal/signup-event', { method: 'POST', body: { event_id: state.eventCap3 } });
      assert.equal(res.status, 201, 're-signup after cancel should work');
      state.portalReg = res.json.id;
    });

    await t.test('签到 / 签退、0.5h 取整与重复签退不重复计', async () => {
      let res = await admin.req(`/api/registrations/${state.regA}/checkout`, { method: 'POST' });
      assert.equal(res.status, 400, 'checkout before checkin should be 400');

      res = await admin.req(`/api/registrations/${state.regA}/checkin`, { method: 'POST' });
      assert.equal(res.status, 200, res.text);
      res = await volunteer.req(`/api/registrations/${state.regA}/checkin`, { method: 'POST' });
      assert.equal(res.status, 403);

      res = await admin.req(`/api/registrations/${state.regA}/checkout`, { method: 'POST' });
      assert.equal(res.status, 200, res.text);
      assert.equal(res.json.hours, 0.5, 'immediate checkout rounds to 0.5h');

      res = await admin.req(`/api/registrations/${state.regA}/checkout`, { method: 'POST' });
      assert.equal(res.status, 200);
      assert.equal(res.json.hours, 0.5);

      res = await admin.req(`/api/hours?volunteer_id=${state.volunteerA}`);
      const linked = res.json.records.filter((r) => r.event_id === state.eventCap1);
      assert.equal(linked.length, 1, 'repeat checkout must not duplicate hours records');
      assert.equal(linked[0].hours, 0.5);
      state.checkoutHours = linked[0].id;
    });

    await t.test('手动时长关联活动、删除活动后解绑、删除时长权限', async () => {
      let res = await admin.req('/api/hours', {
        method: 'POST',
        body: { volunteer_id: state.volunteerA, title: `Smoke手动${RUN}`, hours: 2, date: today, type: '活动', event_id: state.eventCap1 },
      });
      assert.equal(res.status, 201, res.text);
      state.manualHours = res.json.id;

      res = await admin.req(`/api/hours?volunteer_id=${state.volunteerA}`);
      let rec = res.json.records.find((r) => r.id === state.manualHours);
      assert.equal(rec.event_id, state.eventCap1);

      res = await admin.req('/api/hours', { method: 'POST', body: { volunteer_id: state.volunteerA, title: '负时长', hours: -2 } });
      assert.equal(res.status, 400);
      res = await admin.req('/api/hours', {
        method: 'POST',
        body: { volunteer_id: state.volunteerA, title: '坏日期', hours: 1, date: 'not-a-date' },
      });
      assert.equal(res.status, 400, 'invalid date should be 400');
      res = await admin.req('/api/hours', { method: 'POST', body: { volunteer_id: 'missing', title: 'x', hours: 1 } });
      assert.equal(res.status, 404);

      res = await volunteer.req(`/api/hours/${state.manualHours}`, { method: 'DELETE' });
      assert.equal(res.status, 403, 'volunteers cannot delete hours records');

      res = await admin.req(`/api/events/${state.eventCap1}`, { method: 'DELETE' });
      assert.equal(res.status, 200);
      res = await admin.req(`/api/hours?volunteer_id=${state.volunteerA}`);
      rec = res.json.records.find((r) => r.id === state.manualHours);
      assert.ok(rec, 'manual hours record survives event deletion');
      assert.equal(rec.event_id, null, 'deleted event unbinds hours record');

      res = await admin.req(`/api/hours/${state.manualHours}`, { method: 'DELETE' });
      assert.equal(res.status, 200);
    });

    await t.test('公告与设置、登出', async () => {
      let res = await organizer.req('/api/announcements', {
        method: 'POST',
        body: { title: `Smoke公告${RUN}`, body: '内容', level: 'info' },
      });
      assert.equal(res.status, 201);
      const annId = res.json.id;
      res = await organizer.req(`/api/announcements/${annId}`, { method: 'DELETE' });
      assert.equal(res.status, 403);
      res = await admin.req(`/api/announcements/${annId}`, { method: 'DELETE' });
      assert.equal(res.status, 200);

      res = await admin.req('/api/settings');
      assert.equal(res.status, 200);
      const originalName = res.json.settings.org_name;
      res = await admin.req('/api/settings', { method: 'PUT', body: { org_name: `Smoke公益${RUN}` } });
      assert.equal(res.status, 200);
      res = await admin.req('/api/settings');
      assert.equal(res.json.settings.org_name, `Smoke公益${RUN}`);
      await admin.req('/api/settings', { method: 'PUT', body: { org_name: originalName } });

      const disposable = new Client();
      await disposable.login('volunteer@vms.local', 'volunteer123');
      res = await disposable.req('/api/auth/logout', { method: 'POST' });
      assert.equal(res.status, 200);
      res = await disposable.req('/api/auth/me');
      assert.equal(res.json.session, null);
      res = await disposable.req('/portal/my');
      assert.equal(res.status, 307);
    });

    state.cleanupEvents = [];
    state.cleanupVolunteers = [];

    await t.test('权限隔离、活动审核与默认置顶排序', async () => {
      // Organizer cannot modify global settings
      let res = await organizer.req('/api/settings', { method: 'PUT', body: { org_name: '越权修改' } });
      assert.equal(res.status, 403, 'organizer cannot PUT /api/settings');

      // Organizer cannot edit admin's event
      res = await organizer.req(`/api/events/${state.eventCap3}`, { method: 'PATCH', body: { title: '越权编辑' } });
      assert.equal(res.status, 403, 'organizer cannot PATCH admin event');

      // Organizer submits pending_review event
      res = await organizer.req('/api/events', {
        method: 'POST',
        body: {
          title: `Smoke审核活动${RUN}`,
          start_at: iso(10, 9),
          end_at: iso(10, 13),
          capacity: 5,
          status: 'pending_review',
        },
      });
      assert.equal(res.status, 201, res.text);
      const revEventId = res.json.id;
      state.cleanupEvents.push(revEventId);

      // Should appear first for organizer (newest sort), and NOT in public list while pending_review
      res = await organizer.req('/api/events');
      assert.equal(res.json.events[0]?.id, revEventId, 'newest created event should appear first');

      res = await volunteer.req('/api/events?public=1');
      assert.ok(!res.json.events.some((e) => e.id === revEventId), 'pending_review event hidden from public');

      // Admin approves
      res = await admin.req(`/api/events/${revEventId}/review`, {
        method: 'POST',
        body: { decision: 'approve' },
      });
      assert.equal(res.status, 200);
      res = await volunteer.req('/api/events?public=1');
      assert.ok(res.json.events.some((e) => e.id === revEventId), 'approved event visible in public');
    });

    await t.test('并发抢名额防超卖与同时间防冲突自动互斥失效', async () => {
      // Create 4 overlapping events on day +15 (09:00-12:00)
      const overlapIds = [];
      for (let i = 0; i < 4; i++) {
        const r = await admin.req('/api/events', {
          method: 'POST',
          body: {
            title: `Smoke冲突${i}-${RUN}`,
            start_at: iso(15, 9 + (i % 2)),
            end_at: iso(15, 13),
            capacity: 2,
            status: 'open',
          },
        });
        assert.equal(r.status, 201);
        overlapIds.push(r.json.id);
        state.cleanupEvents.push(r.json.id);
      }

      // Concurrency test: 5 fresh volunteers race for overlapIds[0] (capacity=2)
      const racers = [];
      for (let i = 0; i < 5; i++) {
        const c = new Client();
        const r = await c.req('/api/portal/register', {
          method: 'POST',
          body: { name: `Racer${i}-${RUN}`, email: `racer-${i}-${RUN}@example.com`, password: 'secret123' },
        });
        assert.equal(r.status, 200);
        racers.push(c);
      }
      const raceResults = await Promise.all(
        racers.map((c) => c.req('/api/portal/signup-event', { method: 'POST', body: { event_id: overlapIds[0] } })),
      );
      const okCount = raceResults.filter((r) => r.status === 201).length;
      const fullCount = raceResults.filter((r) => r.status === 409).length;
      assert.equal(okCount, 2, `exactly 2 should win capacity=2 race, got ${okCount}`);
      assert.equal(fullCount, 3, `remaining 3 should get 409, got ${fullCount}`);

      // Multi-pending conflict test with `volunteer` (demo account林晓楠)
      const p1 = await volunteer.req('/api/portal/signup-event', { method: 'POST', body: { event_id: overlapIds[1] } });
      const p2 = await volunteer.req('/api/portal/signup-event', { method: 'POST', body: { event_id: overlapIds[2] } });
      const p3 = await volunteer.req('/api/portal/signup-event', { method: 'POST', body: { event_id: overlapIds[3] } });
      assert.equal(p1.status, 201, p1.text);
      assert.equal(p2.status, 201, p2.text);
      assert.equal(p3.status, 201, p3.text);

      // 4th overlapping pending event should fail (max_overlapping_pending=3)
      const ev4 = await admin.req('/api/events', {
        method: 'POST',
        body: { title: `Smoke冲突超限-${RUN}`, start_at: iso(15, 10), end_at: iso(15, 12), capacity: 5, status: 'open' },
      });
      state.cleanupEvents.push(ev4.json.id);
      const p4 = await volunteer.req('/api/portal/signup-event', { method: 'POST', body: { event_id: ev4.json.id } });
      assert.equal(p4.status, 409, '4th overlapping pending should be blocked');

      // Approve p1 -> p2 and p3 must auto-reject
      const appRes = await admin.req(`/api/registrations/${p1.json.id}`, {
        method: 'PATCH',
        body: { status: 'approved' },
      });
      assert.equal(appRes.status, 200);
      assert.equal(appRes.json.auto_rejected_conflicts, 2, 'other 2 overlapping pending regs should auto-reject');

      // Now signing up for ev4 (overlapping approved p1) must be hard-blocked
      const p4After = await volunteer.req('/api/portal/signup-event', { method: 'POST', body: { event_id: ev4.json.id } });
      assert.equal(p4After.status, 409, 'cannot sign up when overlapping approved event exists');
    });

    await t.test('地理围栏防伪签到、双模二维码、个人收款码直付核对与90天爽约信用控制', async () => {
      // Ensure removed clearing/OAuth endpoints are gone
      let res = await admin.req('/api/settlements/run', { method: 'POST' });
      assert.equal(res.status, 404, 'auto-settlement endpoint must be removed');
      res = await volunteer.req('/api/portal/payout-accounts/mock-oauth', { method: 'POST', body: { token: 'x' } });
      assert.equal(res.status, 404, 'mock OAuth payout endpoint must be removed');

      // Create an active event starting 1h ago and ending 3h from now (checkin window open)
      const startNow = new Date(Date.now() - 3600_000).toISOString();
      const endLater = new Date(Date.now() + 3 * 3600_000).toISOString();

      res = await organizer.req('/api/events', {
        method: 'POST',
        body: {
          title: `Smoke围栏补贴-${RUN}`,
          start_at: startNow,
          end_at: endLater,
          capacity: 5,
          status: 'open',
          checkin_required: 1,
          geofence_enabled: 1,
          checkin_lat: 39.9042,
          checkin_lng: 116.4074,
          checkin_radius_m: 200,
          allowance_type: 'hourly',
          allowance_amount: 2000, // ¥20/h -> 4h * 5 * 2000 = 40000
          allowance_note: '交通餐补参考 ¥20/时，由组织者直接转账',
          allowed_payout_methods: ['wechat', 'alipay', 'cash'],
        },
      });
      assert.equal(res.status, 201, res.text);
      assert.equal(res.json.allowance_budget, 40000);
      const geoEventId = res.json.id;
      state.cleanupEvents.push(geoEventId);

      // Volunteer saves personal WeChat collection QR / account
      res = await volunteer.req('/api/portal/payout-accounts', {
        method: 'POST',
        body: {
          channel: 'wechat',
          account_name: '林晓楠',
          account_no: 'wx_smoke_personal',
          qr_image_url: 'data:image/png;base64,iVBORw0KGgo=',
        },
      });
      assert.equal(res.status, 201, res.text);

      // Volunteer signs up with wechat
      res = await volunteer.req('/api/portal/signup-event', {
        method: 'POST',
        body: { event_id: geoEventId, payout_method: 'wechat' },
      });
      assert.equal(res.status, 201, res.text);
      const regId = res.json.id;

      // Organizer approves
      res = await organizer.req(`/api/registrations/${regId}`, { method: 'PATCH', body: { status: 'approved' } });
      assert.equal(res.status, 200);

      // Fetch QR pack as organizer
      res = await organizer.req(`/api/events/${geoEventId}/qrcode`);
      assert.equal(res.status, 200, res.text);
      const { staticToken, dynamicToken } = res.json;
      assert.ok(staticToken.startsWith('v1:static:'));
      assert.ok(dynamicToken.startsWith('v1:dyn:'));

      // Spoof checks: outside geofence -> 403
      res = await volunteer.req('/api/portal/checkin', {
        method: 'POST',
        body: { registration_id: regId, lat: 40.0, lng: 116.5, accuracy: 20 },
      });
      assert.equal(res.status, 403, 'outside geofence should fail');

      // Poor accuracy -> 400
      res = await volunteer.req('/api/portal/checkin', {
        method: 'POST',
        body: { registration_id: regId, lat: 39.9042, lng: 116.4074, accuracy: 2000 },
      });
      assert.equal(res.status, 400, 'low GPS accuracy should fail');

      // Static QR without GPS -> 400
      res = await volunteer.req('/api/portal/checkin', {
        method: 'POST',
        body: { registration_id: regId, qr_token: staticToken },
      });
      assert.equal(res.status, 400, 'static QR must require GPS when geofence enabled');

      // Dynamic QR checkin -> 200
      res = await volunteer.req('/api/portal/checkin', {
        method: 'POST',
        body: { registration_id: regId, qr_token: dynamicToken, client_ts: Date.now() },
      });
      assert.equal(res.status, 200, res.text);
      assert.equal(res.json.method, 'qr_dynamic');

      // Checkout inside geofence -> 200
      res = await volunteer.req('/api/portal/checkout', {
        method: 'POST',
        body: { registration_id: regId, lat: 39.9043, lng: 116.4075, accuracy: 15, client_ts: Date.now() },
      });
      assert.equal(res.status, 200, res.text);
      assert.equal(res.json.hours, 0.5);

      // Organizer views direct-transfer checklist with volunteer's personal QR & marks disbursed
      res = await organizer.req(`/api/events/${geoEventId}/disbursements`);
      assert.equal(res.status, 200, res.text);
      assert.equal(res.json.items.length, 1);
      assert.equal(res.json.items[0].amount, 1000); // 0.5h * 2000 cents/h
      assert.equal(res.json.items[0].qr_image_url, 'data:image/png;base64,iVBORw0KGgo=');

      res = await organizer.req(`/api/events/${geoEventId}/disbursements`, {
        method: 'POST',
        body: { registration_id: regId, note: '已扫码微信直转10元' },
      });
      assert.equal(res.status, 200, res.text);
      const disbId = res.json.disbursement_id;

      // Volunteer confirms receipt
      res = await volunteer.req(`/api/portal/disbursements/${disbId}/confirm`, {
        method: 'POST',
        body: { decision: 'confirmed' },
      });
      assert.equal(res.status, 200, res.text);
      assert.equal(res.json.status, 'confirmed');

      // Batch confirm attendance (non-mandatory checkin) + no-show credit limit test
      const noShowClient = new Client();
      await noShowClient.req('/api/portal/register', {
        method: 'POST',
        body: { name: `NoShow${RUN}`, email: `noshow-${RUN}@example.com`, password: 'secret123' },
      });

      const noShowEvIds = [];
      for (let i = 0; i < 4; i++) {
        const er = await organizer.req('/api/events', {
          method: 'POST',
          body: {
            title: `Smoke爽约测试${i}-${RUN}`,
            start_at: iso(20 + i, 9),
            end_at: iso(20 + i, 12),
            capacity: 5,
            status: 'open',
            checkin_required: 0,
          },
        });
        assert.equal(er.status, 201);
        noShowEvIds.push(er.json.id);
        state.cleanupEvents.push(er.json.id);
      }

      for (let i = 0; i < 3; i++) {
        const sr = await noShowClient.req('/api/portal/signup-event', {
          method: 'POST',
          body: { event_id: noShowEvIds[i] },
        });
        assert.equal(sr.status, 201);
        const rid = sr.json.id;
        await organizer.req(`/api/registrations/${rid}`, { method: 'PATCH', body: { status: 'approved' } });
        const nsr = await organizer.req(`/api/registrations/${rid}/no-show`, {
          method: 'POST',
          body: { reason: '未到场测试' },
        });
        assert.equal(nsr.status, 200);
        assert.equal(nsr.json.no_show, 1);
      }

      // 4th event signup must be blocked by max_no_show_90d=3
      const blockedRes = await noShowClient.req('/api/portal/signup-event', {
        method: 'POST',
        body: { event_id: noShowEvIds[3] },
      });
      assert.equal(blockedRes.status, 403, '3 no-shows in 90d should block self-signup');
      assert.match(blockedRes.json.error, /爽约/);
    });

    await t.test('预置分类、组织入驻与实名发布/报名限制、规模上限、导航与日历提醒', async () => {
      // 1. Admin presets a new event category
      let res = await admin.req('/api/categories', {
        method: 'POST',
        body: { name: `Smoke分类${RUN}`, color: '#1e7b4f', sort_order: 15 },
      });
      assert.equal(res.status, 201, res.text);
      const catId = res.json.id;
      res = await admin.req('/api/categories');
      assert.ok(res.json.categories.some((c) => c.id === catId));
      await admin.req(`/api/categories/${catId}`, { method: 'DELETE' });

      // 2. Organizer onboarding + KYC gate + max 2 orgs per user/profile
      const newOrgClient = new Client();
      res = await newOrgClient.req('/api/portal/organizer-apply', {
        method: 'POST',
        body: {
          email: `neworg-${RUN}@example.com`,
          password: 'secret123',
          org_name: `测试俱乐部A-${RUN}`,
          org_type: 'club',
          city: '北京',
          contact_name: '张主办',
          contact_phone: '13811112222',
          license_no: `LIC-${RUN}`,
        },
      });
      assert.equal(res.status, 201, res.text);
      const orgAId = res.json.organization_id;
      assert.equal(res.json.status, 'pending', 'unverified org stays pending');

      // Cannot publish open event without KYC + approved org, but draft is allowed
      res = await newOrgClient.req('/api/events', {
        method: 'POST',
        body: { title: '未实名禁发正式', start_at: iso(25, 9), end_at: iso(25, 12), capacity: 10, status: 'open' },
      });
      assert.equal(res.status, 403, 'unverified organizer cannot publish open event');

      res = await newOrgClient.req('/api/events', {
        method: 'POST',
        body: { title: `Smoke草稿-${RUN}`, start_at: iso(25, 9), end_at: iso(25, 12), capacity: 10, status: 'draft' },
      });
      assert.equal(res.status, 201, 'draft allowed before KYC');
      state.cleanupEvents.push(res.json.id);

      // Complete KYC + face verification
      res = await newOrgClient.req('/api/kyc/verify', {
        method: 'POST',
        body: {
          real_name: '张主办',
          id_type: 'id_card',
          id_number: '110101199203031234',
          face_verified: true,
        },
      });
      assert.equal(res.status, 200, res.text);
      assert.equal(res.json.kyc_status, 'verified');

      // Admin approves orgA
      res = await admin.req(`/api/organizations/${orgAId}/review`, {
        method: 'POST',
        body: { decision: 'approve' },
      });
      assert.equal(res.status, 200);

      // Create 2nd org with same license_no -> succeeds (limit 2)
      res = await newOrgClient.req('/api/organizations', {
        method: 'POST',
        body: {
          name: `测试俱乐部B-${RUN}`,
          contact_name: '张主办',
          contact_phone: '13811112222',
          license_no: `LIC-${RUN}`,
        },
      });
      assert.equal(res.status, 201, res.text);

      // 3rd org for same user / same profile -> blocked (409)
      res = await newOrgClient.req('/api/organizations', {
        method: 'POST',
        body: {
          name: `测试俱乐部C-${RUN}`,
          contact_name: '张主办',
          contact_phone: '13811112222',
          license_no: `LIC-${RUN}`,
        },
      });
      assert.equal(res.status, 409, '3rd org per user/profile must be blocked');

      // 3. Global max_event_capacity & max_org_total_capacity checks
      res = await newOrgClient.req('/api/events', {
        method: 'POST',
        body: {
          title: '超单场上限',
          organization_id: orgAId,
          start_at: iso(26, 9),
          end_at: iso(26, 12),
          capacity: 5000, // > default 1000
          status: 'open',
        },
      });
      assert.equal(res.status, 400, 'exceeding max_event_capacity should be 400');

      // Temporarily lower org cap to 15 and test cumulative org limit
      await admin.req('/api/settings', { method: 'PUT', body: { max_org_total_capacity: '15' } });
      res = await newOrgClient.req('/api/events', {
        method: 'POST',
        body: {
          title: `Smoke实名限报-${RUN}`,
          organization_id: orgAId,
          start_at: iso(26, 9),
          end_at: iso(26, 12),
          capacity: 10,
          status: 'open',
          require_kyc: 1,
        },
      });
      assert.equal(res.status, 201, res.text);
      const kycEventId = res.json.id;
      state.cleanupEvents.push(kycEventId);

      res = await newOrgClient.req('/api/events', {
        method: 'POST',
        body: {
          title: '超组织总上限',
          organization_id: orgAId,
          start_at: iso(27, 9),
          end_at: iso(27, 12),
          capacity: 8, // 10 + 8 = 18 > 15
          status: 'open',
        },
      });
      assert.equal(res.status, 409, 'exceeding max_org_total_capacity should be 409');
      await admin.req('/api/settings', { method: 'PUT', body: { max_org_total_capacity: '5000' } });

      // 4. Participant KYC gate + ICS + Notifications
      const partClient = new Client();
      await partClient.req('/api/portal/register', {
        method: 'POST',
        body: { name: `KycPart${RUN}`, email: `kycpart-${RUN}@example.com`, password: 'secret123' },
      });

      // Unverified participant blocked on require_kyc=1 event
      res = await partClient.req('/api/portal/signup-event', {
        method: 'POST',
        body: { event_id: kycEventId },
      });
      assert.equal(res.status, 403, 'unverified participant blocked on require_kyc event');

      // Complete participant KYC + face verify
      res = await partClient.req('/api/kyc/verify', {
        method: 'POST',
        body: {
          real_name: '李参与',
          id_type: 'id_card',
          id_number: '110101199808087788',
          face_verified: true,
        },
      });
      assert.equal(res.status, 200);

      res = await partClient.req('/api/portal/signup-event', {
        method: 'POST',
        body: { event_id: kycEventId },
      });
      assert.equal(res.status, 201, res.text);

      // ICS calendar export & notifications
      res = await partClient.req(`/api/events/${kycEventId}/ics`);
      assert.equal(res.status, 200);
      assert.match(res.text, /BEGIN:VCALENDAR/);

      res = await partClient.req('/api/portal/notifications', {
        method: 'POST',
        body: { reminder_hours_before: 48 },
      });
      assert.equal(res.status, 200);
      res = await partClient.req('/api/portal/notifications');
      assert.equal(res.status, 200);
      assert.equal(res.json.reminder_hours_before, 48);
    });
  } finally {
    // 清理：事件级联清理报名与结算单；志愿者删除会级联清理时长
    for (const eid of state.cleanupEvents ?? []) {
      await admin.req(`/api/events/${eid}`, { method: 'DELETE' });
    }
    if (state.eventCap1) await admin.req(`/api/events/${state.eventCap1}`, { method: 'DELETE' });
    if (state.eventCap1b) await admin.req(`/api/events/${state.eventCap1b}`, { method: 'DELETE' });
    if (state.eventCap3) await admin.req(`/api/events/${state.eventCap3}`, { method: 'DELETE' });
    if (state.volunteerA) await admin.req(`/api/volunteers/${state.volunteerA}`, { method: 'DELETE' });
    if (state.volunteerB) await admin.req(`/api/volunteers/${state.volunteerB}`, { method: 'DELETE' });
  }
});
