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
  } finally {
    // 清理：事件级联清理报名；志愿者删除会级联清理时长
    if (state.eventCap1) await admin.req(`/api/events/${state.eventCap1}`, { method: 'DELETE' });
    if (state.eventCap1b) await admin.req(`/api/events/${state.eventCap1b}`, { method: 'DELETE' });
    if (state.eventCap3) await admin.req(`/api/events/${state.eventCap3}`, { method: 'DELETE' });
    if (state.volunteerA) await admin.req(`/api/volunteers/${state.volunteerA}`, { method: 'DELETE' });
    if (state.volunteerB) await admin.req(`/api/volunteers/${state.volunteerB}`, { method: 'DELETE' });
  }
});
