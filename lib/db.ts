import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { hashPassword } from './password';

const DATA_DIR = join(process.cwd(), 'data');
const DB_PATH = process.env.VMS_DB_PATH || join(DATA_DIR, 'vms.sqlite');

let cached: Database.Database | null = null;

export function uid(prefix = ''): string {
  return prefix + randomBytes(8).toString('hex');
}

export function getDb(): Database.Database {
  if (cached) return cached;
  mkdirSync(dirname(DB_PATH), { recursive: true });
  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  migrate(db);
  if (process.env.VMS_SKIP_SEED !== '1') seedIfEmpty(db);
  ensureAdmin(db);
  cached = db;
  return db;
}

/**
 * A fresh database must always have a way in. When the demo seed is skipped,
 * or when an existing install has no administrator, create one from env vars.
 */
function ensureAdmin(db: Database.Database): void {
  const hasAdmin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
  if (hasAdmin) return;

  const email = (process.env.VMS_ADMIN_EMAIL || 'admin@vms.local').trim().toLowerCase();
  const password = process.env.VMS_ADMIN_PASSWORD || 'admin123';
  const name = (process.env.VMS_ADMIN_NAME || '管理员').trim() || '管理员';
  const existing = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(email) as { id: string } | undefined;
  if (existing) {
    db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(existing.id);
    return;
  }

  db.prepare('INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)').run(
    uid('u'),
    name,
    email,
    hashPassword(password),
    'admin',
  );
  if (!process.env.VMS_ADMIN_PASSWORD) {
    console.warn(`[vms] 未设置 VMS_ADMIN_PASSWORD，已创建默认管理员 ${email} / admin123；生产环境请通过 VMS_ADMIN_PASSWORD 设置强密码。`);
  }
}

export function logActivity(db: Database.Database, type: string, message: string, actor: string | null): void {
  db.prepare('INSERT INTO activity (id, type, message, actor) VALUES (?, ?, ?, ?)').run(uid('a'), type, message, actor);
}

function migrate(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'volunteer',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS volunteers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      gender TEXT,
      phone TEXT,
      email TEXT,
      city TEXT,
      org TEXT,
      title TEXT,
      skills TEXT NOT NULL DEFAULT '[]',
      interests TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'active',
      note TEXT,
      joined_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      summary TEXT,
      description TEXT,
      category TEXT NOT NULL DEFAULT '其他',
      location TEXT,
      city TEXT,
      start_at TEXT NOT NULL,
      end_at TEXT NOT NULL,
      capacity INTEGER NOT NULL DEFAULT 0,
      cover_color TEXT,
      status TEXT NOT NULL DEFAULT 'open',
      requirements TEXT,
      organizer TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS registrations (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      volunteer_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      checked_in_at TEXT,
      checked_out_at TEXT,
      hours REAL NOT NULL DEFAULT 0,
      note TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (event_id, volunteer_id),
      FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
      FOREIGN KEY (volunteer_id) REFERENCES volunteers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS hours_records (
      id TEXT PRIMARY KEY,
      volunteer_id TEXT NOT NULL,
      event_id TEXT,
      title TEXT NOT NULL,
      hours REAL NOT NULL,
      date TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT '活动',
      note TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (volunteer_id) REFERENCES volunteers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      level TEXT NOT NULL DEFAULT 'info',
      pinned INTEGER NOT NULL DEFAULT 0,
      published INTEGER NOT NULL DEFAULT 1,
      author TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activity (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      message TEXT NOT NULL,
      actor TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_reg_event ON registrations(event_id);
    CREATE INDEX IF NOT EXISTS idx_reg_vol ON registrations(volunteer_id);
    CREATE INDEX IF NOT EXISTS idx_reg_event_status ON registrations(event_id, status);
    CREATE INDEX IF NOT EXISTS idx_reg_vol_status ON registrations(volunteer_id, status);
    CREATE INDEX IF NOT EXISTS idx_hours_vol ON hours_records(volunteer_id);
    CREATE INDEX IF NOT EXISTS idx_hours_date ON hours_records(date);
    CREATE INDEX IF NOT EXISTS idx_hours_event ON hours_records(event_id);
    CREATE INDEX IF NOT EXISTS idx_hours_vol_date ON hours_records(volunteer_id, date);
    CREATE INDEX IF NOT EXISTS idx_events_start ON events(start_at);
    CREATE INDEX IF NOT EXISTS idx_events_status_start ON events(status, start_at);
    CREATE INDEX IF NOT EXISTS idx_ann_pub_pin ON announcements(published, pinned, created_at);
    CREATE INDEX IF NOT EXISTS idx_activity_created ON activity(created_at);
  `);
  // idempotent migration: link volunteers to user accounts
  try { db.exec('ALTER TABLE volunteers ADD COLUMN user_id TEXT'); } catch { /* column exists */ }
  db.exec('CREATE INDEX IF NOT EXISTS idx_vol_user ON volunteers(user_id)');
  // idempotent migration: tie auto-generated hours records to their registration so
  // re-checkout never updates an unrelated manual record for the same event/day.
  try { db.exec('ALTER TABLE hours_records ADD COLUMN registration_id TEXT'); } catch { /* column exists */ }
  db.exec('CREATE INDEX IF NOT EXISTS idx_hours_reg ON hours_records(registration_id)');
}

const CATEGORY_COLORS: Record<string, string> = {
  社区服务: '#1b6c80',
  环保: '#1e7b4f',
  教育: '#2f70bb',
  医疗: '#c4242a',
  敬老: '#a86f0c',
  灾害救援: '#92400e',
  文体: '#2f70bb',
  动物: '#a86f0c',
  其他: '#5d5f60',
};

export function categoryColor(category: string): string {
  return CATEGORY_COLORS[category] || '#1b6c80';
}

function seedIfEmpty(db: Database.Database): void {
  db.transaction(() => {
    const count = db
      .prepare(
        `SELECT (SELECT COUNT(*) FROM volunteers) AS volunteers,
                (SELECT COUNT(*) FROM users) AS users`,
      )
      .get() as { volunteers: number; users: number };
    if (count.volunteers > 0 || count.users > 0) return;

    const orgPassword = hashPassword('volunteer123');

  const insertUser = db.prepare('INSERT OR IGNORE INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)');
  insertUser.run(uid('u'), '管理员', 'admin@vms.local', hashPassword('admin123'), 'admin');
  insertUser.run(uid('u'), '陈组织者', 'organizer@vms.local', hashPassword('organizer123'), 'organizer');
  insertUser.run(uid('u'), '林晓楠', 'volunteer@vms.local', orgPassword, 'volunteer');
  const volUserId = (db.prepare('SELECT id FROM users WHERE lower(email) = ?').get('volunteer@vms.local') as { id: string }).id;

  const vols = [
    ['林晓楠', '女', '13800138001', 'volunteer@vms.local', '北京', '星辰公益', '社区服务', ['社区服务', '活动策划', '摄影'], ['教育', '环保']],
    ['王浩', '男', '13900139002', 'wanghao@starlight.cn', '上海', '爱心之家', '活动执行', ['后勤', '舞台搭建', '急救'], ['敬老', '环保']],
    ['陈雨萱', '女', '13700137003', 'chenyuxuan@starlight.cn', '广州', '青蓝基金会', '教育项目', ['教学', '课程设计'], ['教育', '儿童']],
    ['赵子轩', '男', '13600136004', 'zhaozixuan@starlight.cn', '深圳', '星辰公益', '环保项目', ['环保', '数据统计'], ['环保', '动物']],
    ['刘思琪', '女', '13500135005', 'liusiqi@starlight.cn', '杭州', '暖心社', '敬老服务', ['陪护', '手工'], ['敬老']],
    ['张伟', '男', '13400134006', 'zhangwei@starlight.cn', '成都', '爱心之家', '急救', ['急救', '安全员'], ['医疗']],
    ['李娜', '女', '13300133007', 'lina@starlight.cn', '武汉', '青蓝基金会', '传播', ['摄影', '文案', '新媒体'], ['教育', '文体']],
    ['孙悦', '女', '13200132008', 'sunyue@starlight.cn', '南京', '星辰公益', '社区服务', ['家政', '陪伴'], ['敬老', '教育']],
    ['周航', '男', '13100131009', 'zhouhang@starlight.cn', '西安', '暖心社', '文体', ['篮球', '带队', '绘画'], ['文体', '儿童']],
    ['吴敏', '女', '13000130010', 'wumin@starlight.cn', '重庆', '爱心之家', '募资', ['公众演讲', '策划'], ['教育']],
    ['郑凯', '男', '15900159011', 'zhengkai@starlight.cn', '天津', '星辰公益', '物资', ['仓储', '司机'], ['环保']],
    ['黄蕾', '女', '15800158012', 'huanglei@starlight.cn', '长沙', '青蓝基金会', '教育项目', ['音乐', '舞蹈'], ['儿童', '文体']],
    ['徐明', '男', '15700157013', 'xuming@starlight.cn', '郑州', '暖心社', '敬老服务', ['司机', '陪护'], ['敬老']],
    ['朱倩', '女', '15600156014', 'zhuqian@starlight.cn', '青岛', '星辰公益', '医疗', ['护理', '心理支持'], ['医疗']],
    ['马超', '男', '15500155015', 'machao@starlight.cn', '大连', '爱心之家', '灾害救援', ['应急', '背负搜救'], ['医疗']],
    ['何静', '女', '15300153016', 'hejing@starlight.cn', '厦门', '青蓝基金会', '传播', ['设计', '插画'], ['教育']],
    ['罗杰', '男', '15200152017', 'luojie@starlight.cn', '苏州', '暖心社', '环保项目', ['分拣', '科普'], ['环保', '动物']],
    ['梁雪', '女', '15000150018', 'liangxue@starlight.cn', '昆明', '星辰公益', '社区服务', ['组织协调'], []],
    ['韩冰', '男', '14900149019', 'hanbing@starlight.cn', '贵阳', '爱心之家', '活动执行', ['摄影', '剪辑'], ['文体']],
    ['唐婷', '女', '14700147020', 'tangting@starlight.cn', '福州', '暖心社', '教育项目', ['教学'], ['儿童']],
    ['许强', '男', '14500145021', 'xuqiang@starlight.cn', '合肥', '星辰公益', '物资', ['司机'], []],
    ['冯洁', '女', '14300143022', 'fengjie@starlight.cn', '济南', '青蓝基金会', '募资', ['文案'], ['教育']],
    ['邓丽', '女', '14100141023', 'dengli@starlight.cn', '南昌', '爱心之家', '志愿者', ['后勤'], []],
    ['曹阳', '男', '13999139924', 'caoyang@starlight.cn', '石家庄', '暖心社', '志愿者', ['装卸'], ['环保']],
  ];

  const insertVol = db.prepare(`INSERT INTO volunteers
    (id, name, gender, phone, email, city, org, title, skills, interests, status, joined_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const volIds: string[] = [];
  const now = Date.now();
  vols.forEach((v, i) => {
    const id = uid('v');
    volIds.push(id);
    const status = i === 22 ? 'pending' : i === 23 ? 'inactive' : 'active';
    const joined = new Date(now - (i * 9 + 5) * 86400000).toISOString();
    insertVol.run(id, v[0], v[1], v[2], v[3], v[4], v[5], v[6], JSON.stringify(v[7]), JSON.stringify(v[8]), status, joined);
  });

  const events = [
    ['社区老年义诊', '为社区老人提供免费健康咨询与基础检查，配合专业医务人员。', '社区服务', '朝阳社区服务中心', '北京', 8, 'open', 40, '需佩戴口罩，自带健康宝截图。', '爱心之家'],
    ['城市河道清洁行动', '组织志愿者清理河道垃圾，开展环保科普。', '环保', '朝阳公园北门集合', '北京', 7, 'open', 60, '自备手套，穿防滑鞋。', '星辰公益'],
    ['乡村助学一日课堂', '走进乡村学校，为留守儿童开展兴趣课与辅导。', '教育', '青山乡中心小学', '河南', 14, 'open', 25, '有教学经验者优先，自备讲义。', '青蓝基金会'],
    ['空巢老人陪伴日', '为独居老人提供聊天陪伴、手工与生活帮助。', '敬老', '暖心之家日间照料中心', '杭州', 21, 'open', 30, '耐心沟通，会手工加分。', '暖心社'],
    ['急救知识普及工作坊', '教会居民心肺复苏与止血包扎等急救基础。', '医疗', '社区文化活动室', '成都', 11, 'open', 35, '将发放急救训练教材。', '爱心之家'],
    ['流浪动物清扫与领养日', '清理动物庇护所，协助体检与领养宣传。', '动物', '爱宠之家庇护所', '南京', 18, 'open', 24, '对动物无过敏。', '星辰公益'],
    ['社区志愿者培训营', '新人入门培训：服务礼仪、安全、沟通。', '教育', '线上 + 线下', '全国', 25, 'open', 100, '请准时参加线上部分。', '星辰公益'],
    ['灾后重建物资分拣', '对捐赠物资进行分类、整理与打包。', '灾害救援', '临时仓库', '河南', 4, 'ongoing', 50, '全天候作业，自备水。', '爱心之家'],
    ['图书馆故事会', '为儿童举办故事会与阅读推广。', '文体', '市图书馆儿童区', '上海', 24, 'open', 20, '声音洪亮者优先。', '青蓝基金会'],
    ['老旧小区适老化改造志愿', '协助老人安装扶手、防滑地贴等改造辅助。', '社区服务', '幸福里小区', '北京', 28, 'open', 30, '有基础动手能力。', '暖心社'],
    ['社区垃圾分类宣传周', '摆台讲解、分发宣传册，引导居民正确分类。', '环保', '小区大门口', '广州', -9, 'finished', 16, '—', '星辰公益'],
    ['儿童绘画工作坊', '引导孩子用绘画表达情绪。', '教育', '儿童活动室', '成都', -3, 'finished', 18, '—', '青蓝基金会'],
  ];

  const insertEvent = db.prepare(`INSERT INTO events
    (id, title, summary, description, category, location, city, start_at, end_at, capacity, cover_color, status, requirements, organizer)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const eventIds: string[] = [];
  events.forEach((e) => {
    const id = uid('e');
    eventIds.push(id);
    const start = new Date(now + (e[5] as number) * 86400000);
    start.setHours(9, 0, 0, 0);
    const end = new Date(start.getTime() + 4 * 3600000);
    insertEvent.run(id, e[0], e[1], e[1], e[2], e[3], e[4], start.toISOString(), end.toISOString(), e[7], categoryColor(e[2] as string), e[6], e[8], e[9]);
  });

  const insertReg = db.prepare(`INSERT INTO registrations
    (id, event_id, volunteer_id, status, checked_in_at, checked_out_at, hours, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  const insertHours = db.prepare(`INSERT INTO hours_records
    (id, volunteer_id, event_id, title, hours, date, type, note)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);

  // link the seeded volunteer account
  db.prepare("UPDATE volunteers SET user_id = ? WHERE name = '林晓楠'").run(volUserId);
  // registrations on open/ongoing/finished events
  eventIds.forEach((eid, ei) => {
    const evStatus = events[ei][6] as string;
    const span = evStatus === 'finished' ? 14 : evStatus === 'ongoing' ? 12 : 10;
    const chosen = new Set<string>();
    for (let k = 0; k < span && k < volIds.length; k++) {
      const vid = volIds[(ei * 3 + k * 2) % volIds.length];
      if (chosen.has(vid)) continue;
      chosen.add(vid);
      if (evStatus === 'finished') {
        const start = new Date(now + (events[ei][5] as number) * 86400000);
        start.setHours(9, 0, 0, 0);
        const end = new Date(start.getTime() + 4 * 3600000);
        const hours = 4;
        insertReg.run(uid('r'), eid, vid, 'approved', start.toISOString(), end.toISOString(), hours, start.toISOString());
        insertHours.run(uid('h'), vid, eid, events[ei][0], hours, start.toISOString().slice(0, 10), '活动', null);
      } else if (k % 3 === 0) {
        insertReg.run(uid('r'), eid, vid, 'approved', null, null, 0, new Date(now - k * 3600000).toISOString());
      } else if (k % 3 === 1) {
        insertReg.run(uid('r'), eid, vid, 'pending', null, null, 0, new Date(now - k * 3600000).toISOString());
      } else {
        insertReg.run(uid('r'), eid, vid, 'approved', null, null, 0, new Date(now - k * 3600000).toISOString());
      }
    }
  });

  // extra manual hours (training / 其他)
  for (let i = 0; i < volIds.length; i++) {
    const extra = 2 + (i % 5);
    insertHours.run(uid('h'), volIds[i], null, '入职培训 / 社区宣讲', extra, new Date(now - (i + 2) * 86400000).toISOString().slice(0, 10), '培训', null);
  }

  const announcements = [
    ['6月义诊报名开放', '本月15日社区老年义诊开放报名，欢迎有急救或护理经验的志愿者加入。', 'info', 1, '管理员'],
    ['新一轮志愿者培训营', '每周三晚线上培训，覆盖服务礼仪与安全规范，请各组织者转发。', 'success', 0, '陈组织者'],
    ['高温天气作业提醒', '高温期间户外活动请做好防暑，携带水与口罩，必要时调整时间。', 'warning', 1, '管理员'],
    ['志愿时长认定规则更新', '本年度志愿时长认定以签到签退系统记录为准，请按时打卡。', 'info', 0, '管理员'],
  ];
  const insertAnn = db.prepare('INSERT INTO announcements (id, title, body, level, pinned, published, author) VALUES (?, ?, ?, ?, ?, 1, ?)');
  announcements.forEach((a) => insertAnn.run(uid('n'), a[0], a[1], a[2], a[3], a[4]));

    logActivity(db, 'system', '系统已就绪，示例数据已载入', '系统');
  }).immediate();
}
