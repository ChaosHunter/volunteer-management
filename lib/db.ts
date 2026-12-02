import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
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

function ensureAdmin(db: Database.Database): void {
  const hasAdmin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
  if (hasAdmin) return;

  const email = (process.env.VMS_ADMIN_EMAIL || 'admin@vms.local').trim().toLowerCase();
  const password = process.env.VMS_ADMIN_PASSWORD || 'admin123';
  const name = (process.env.VMS_ADMIN_NAME || '管理员').trim() || '管理员';
  const existing = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(email) as { id: string } | undefined;
  if (existing) {
    db.prepare("UPDATE users SET role = 'admin', kyc_status = 'verified', face_verify_status = 'passed' WHERE id = ?").run(
      existing.id,
    );
    return;
  }

  db.prepare(
    "INSERT INTO users (id, name, email, password_hash, role, kyc_status, real_name, face_verify_status) VALUES (?, ?, ?, ?, 'admin', 'verified', ?, 'passed')",
  ).run(uid('u'), name, email, hashPassword(password), name);
  if (!process.env.VMS_ADMIN_PASSWORD) {
    console.warn(`[ams] 未设置 VMS_ADMIN_PASSWORD，已创建默认管理员 ${email} / admin123；生产环境请通过 VMS_ADMIN_PASSWORD 设置强密码。`);
  }
}

export function logActivity(db: Database.Database, type: string, message: string, actor: string | null): void {
  db.prepare('INSERT INTO activity (id, type, message, actor) VALUES (?, ?, ?, ?)').run(uid('a'), type, message, actor);
}

function addColumnIfMissing(db: Database.Database, table: string, columnDef: string): void {
  try {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${columnDef}`);
  } catch {
    /* column already exists */
  }
}

const DEFAULT_CATEGORIES: Array<[string, string, number]> = [
  ['社群聚会', '#1b6c80', 10],
  ['户外运动', '#1e7b4f', 20],
  ['展览演出', '#2f70bb', 30],
  ['沙龙培训', '#a86f0c', 40],
  ['赛事保障', '#c4242a', 50],
  ['市集快闪', '#92400e', 60],
  ['摄影打卡', '#2f70bb', 70],
  ['其他', '#5d5f60', 80],
];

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

    CREATE TABLE IF NOT EXISTS organizations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      org_type TEXT NOT NULL DEFAULT 'club',
      city TEXT,
      contact_name TEXT NOT NULL,
      contact_phone TEXT NOT NULL,
      contact_email TEXT,
      license_no TEXT,
      license_hash TEXT NOT NULL,
      description TEXT,
      owner_user_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      auto_review_status TEXT NOT NULL DEFAULT 'manual_needed',
      auto_review_note TEXT,
      review_note TEXT,
      reviewed_by TEXT,
      reviewed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS event_categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      color TEXT NOT NULL DEFAULT '#1b6c80',
      sort_order INTEGER NOT NULL DEFAULT 100,
      active INTEGER NOT NULL DEFAULT 1,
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

    CREATE TABLE IF NOT EXISTS volunteer_payout_accounts (
      id TEXT PRIMARY KEY,
      volunteer_id TEXT NOT NULL,
      channel TEXT NOT NULL,
      account_no TEXT NOT NULL,
      account_name TEXT NOT NULL,
      qr_image_url TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (volunteer_id) REFERENCES volunteers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS allowance_disbursements (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      registration_id TEXT NOT NULL UNIQUE,
      volunteer_id TEXT NOT NULL,
      channel TEXT NOT NULL,
      amount INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      disbursed_by TEXT,
      disbursed_at TEXT,
      disburse_note TEXT,
      volunteer_confirmed_at TEXT,
      volunteer_feedback TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
      FOREIGN KEY (registration_id) REFERENCES registrations(id) ON DELETE CASCADE,
      FOREIGN KEY (volunteer_id) REFERENCES volunteers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      event_id TEXT,
      type TEXT NOT NULL DEFAULT 'reminder',
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      channel TEXT NOT NULL DEFAULT 'in_app',
      read_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT,
      actor_role TEXT,
      actor_name TEXT,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      reason TEXT,
      ip TEXT,
      payload_json TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_org_owner ON organizations(owner_user_id);
    CREATE INDEX IF NOT EXISTS idx_org_license_hash ON organizations(license_hash);
    CREATE INDEX IF NOT EXISTS idx_org_status ON organizations(status);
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
    CREATE INDEX IF NOT EXISTS idx_events_created ON events(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_ann_pub_pin ON announcements(published, pinned, created_at);
    CREATE INDEX IF NOT EXISTS idx_activity_created ON activity(created_at);
    CREATE INDEX IF NOT EXISTS idx_payout_acc_vol ON volunteer_payout_accounts(volunteer_id, channel);
    CREATE INDEX IF NOT EXISTS idx_disb_event ON allowance_disbursements(event_id);
    CREATE INDEX IF NOT EXISTS idx_disb_vol ON allowance_disbursements(volunteer_id);
    CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_target ON audit_logs(target_type, target_id);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
  `);

  // User KYC & face verification fields
  addColumnIfMissing(db, 'users', "kyc_status TEXT NOT NULL DEFAULT 'unverified'");
  addColumnIfMissing(db, 'users', 'real_name TEXT');
  addColumnIfMissing(db, 'users', 'id_type TEXT');
  addColumnIfMissing(db, 'users', 'id_number_masked TEXT');
  addColumnIfMissing(db, 'users', 'id_number_hash TEXT');
  addColumnIfMissing(db, 'users', "face_verify_status TEXT NOT NULL DEFAULT 'unverified'");
  addColumnIfMissing(db, 'users', 'face_verified_at TEXT');
  addColumnIfMissing(db, 'users', 'kyc_submitted_at TEXT');
  addColumnIfMissing(db, 'users', 'kyc_note TEXT');

  addColumnIfMissing(db, 'volunteers', 'user_id TEXT');
  addColumnIfMissing(db, 'volunteers', 'reminder_hours_before INTEGER NOT NULL DEFAULT 24');
  db.exec('CREATE INDEX IF NOT EXISTS idx_vol_user ON volunteers(user_id)');

  addColumnIfMissing(db, 'hours_records', 'registration_id TEXT');
  db.exec('CREATE INDEX IF NOT EXISTS idx_hours_reg ON hours_records(registration_id)');

  // Activity management columns
  addColumnIfMissing(db, 'events', 'owner_user_id TEXT');
  addColumnIfMissing(db, 'events', 'organization_id TEXT');
  addColumnIfMissing(db, 'events', 'require_kyc INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing(db, 'events', 'review_note TEXT');
  addColumnIfMissing(db, 'events', 'reviewed_by TEXT');
  addColumnIfMissing(db, 'events', 'reviewed_at TEXT');
  addColumnIfMissing(db, 'events', 'checkin_required INTEGER NOT NULL DEFAULT 1');
  addColumnIfMissing(db, 'events', 'geofence_enabled INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing(db, 'events', 'checkin_lat REAL');
  addColumnIfMissing(db, 'events', 'checkin_lng REAL');
  addColumnIfMissing(db, 'events', 'checkin_radius_m INTEGER NOT NULL DEFAULT 200');
  addColumnIfMissing(db, 'events', 'checkin_qr_secret TEXT');
  addColumnIfMissing(db, 'events', "allowance_type TEXT NOT NULL DEFAULT 'none'");
  addColumnIfMissing(db, 'events', 'allowance_amount INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing(db, 'events', 'allowance_budget INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing(db, 'events', 'allowance_note TEXT');
  addColumnIfMissing(db, 'events', "allowed_payout_methods TEXT NOT NULL DEFAULT '[\"cash\"]'");
  db.exec('CREATE INDEX IF NOT EXISTS idx_events_owner ON events(owner_user_id)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_events_org ON events(organization_id)');

  addColumnIfMissing(db, 'registrations', 'payout_method TEXT');
  addColumnIfMissing(db, 'registrations', 'payout_account_id TEXT');
  addColumnIfMissing(db, 'registrations', 'reject_reason TEXT');
  addColumnIfMissing(db, 'registrations', 'no_show INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing(db, 'registrations', 'no_show_at TEXT');
  addColumnIfMissing(db, 'registrations', 'checkin_lat REAL');
  addColumnIfMissing(db, 'registrations', 'checkin_lng REAL');
  addColumnIfMissing(db, 'registrations', 'checkin_accuracy REAL');
  addColumnIfMissing(db, 'registrations', 'checkin_method TEXT');
  addColumnIfMissing(db, 'registrations', 'checkout_lat REAL');
  addColumnIfMissing(db, 'registrations', 'checkout_lng REAL');
  addColumnIfMissing(db, 'registrations', 'checkout_accuracy REAL');
  addColumnIfMissing(db, 'registrations', 'checkout_method TEXT');
  addColumnIfMissing(db, 'registrations', 'suspicious_flag TEXT');

  db.exec("UPDATE events SET checkin_qr_secret = lower(hex(randomblob(16))) WHERE checkin_qr_secret IS NULL");

  // Always ensure default event categories exist
  const catCount = (db.prepare('SELECT COUNT(*) AS c FROM event_categories').get() as { c: number }).c;
  if (catCount === 0) {
    const insCat = db.prepare('INSERT INTO event_categories (id, name, color, sort_order, active) VALUES (?, ?, ?, ?, 1)');
    for (const [name, color, order] of DEFAULT_CATEGORIES) {
      insCat.run(uid('cat'), name, color, order);
    }
  }
}

const CATEGORY_COLORS: Record<string, string> = {
  社群聚会: '#1b6c80',
  户外运动: '#1e7b4f',
  展览演出: '#2f70bb',
  沙龙培训: '#a86f0c',
  赛事保障: '#c4242a',
  市集快闪: '#92400e',
  摄影打卡: '#2f70bb',
  其他: '#5d5f60',
};

export function categoryColor(category: string, db?: Database.Database): string {
  if (db) {
    const row = db.prepare('SELECT color FROM event_categories WHERE name = ?').get(category) as
      | { color: string }
      | undefined;
    if (row?.color) return row.color;
  }
  return CATEGORY_COLORS[category] || '#1b6c80';
}

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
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

    const partPassword = hashPassword('volunteer123');
    const insertUser = db.prepare(
      `INSERT OR IGNORE INTO users
       (id, name, email, password_hash, role, kyc_status, real_name, id_type, id_number_masked, id_number_hash, face_verify_status, face_verified_at)
       VALUES (?, ?, ?, ?, ?, 'verified', ?, 'id_card', ?, ?, 'passed', datetime('now'))`,
    );
    insertUser.run(uid('u'), '管理员', 'admin@vms.local', hashPassword('admin123'), 'admin', '系统管理员', '1101**********0001', sha256('110101199001010001'));
    insertUser.run(uid('u'), '陈组织者', 'organizer@vms.local', hashPassword('organizer123'), 'organizer', '陈明远', '1101**********3412', sha256('110101199102023412'));
    insertUser.run(uid('u'), '林晓楠', 'volunteer@vms.local', partPassword, 'volunteer', '林晓楠', '1101**********5628', sha256('110101199505055628'));

    const adminUserId = (db.prepare('SELECT id FROM users WHERE lower(email) = ?').get('admin@vms.local') as { id: string }).id;
    const orgUserId = (db.prepare('SELECT id FROM users WHERE lower(email) = ?').get('organizer@vms.local') as { id: string }).id;
    const partUserId = (db.prepare('SELECT id FROM users WHERE lower(email) = ?').get('volunteer@vms.local') as { id: string }).id;

    // Seed verified organizations
    const orgMainId = uid('org');
    const orgClubId = uid('org');
    db.prepare(
      `INSERT INTO organizations (id, name, org_type, city, contact_name, contact_phone, contact_email, license_no, license_hash, description, owner_user_id, status, auto_review_status, auto_review_note, reviewed_by, reviewed_at)
       VALUES (?, '星辰活动中心', 'enterprise', '北京', '系统管理员', '13800000001', 'admin@vms.local', '91110105MA00DEMO01', ?, '官方示范活动主办方，承接各类城市社群与文体活动。', ?, 'approved', 'passed', '系统初始化认证通过', '管理员', datetime('now')),
              (?, '风行城市俱乐部', 'club', '北京', '陈明远', '13900000002', 'organizer@vms.local', '91110108MA00DEMO02', ?, '专注于城市户外运动、沙龙培训与赛事现场执行。', ?, 'approved', 'passed', '实名与主体资料自动核验通过', '管理员', datetime('now'))`,
    ).run(
      orgMainId,
      sha256('91110105MA00DEMO01'),
      adminUserId,
      orgClubId,
      sha256('91110108MA00DEMO02'),
      orgUserId,
    );

    const participants = [
      ['林晓楠', '女', '13800138001', 'volunteer@vms.local', '北京', '星辰活动中心', '社群策划', ['活动策划', '摄影'], ['户外运动', '社群聚会']],
      ['王浩', '男', '13900139002', 'wanghao@starlight.cn', '上海', '风行城市俱乐部', '现场执行', ['后勤', '舞台搭建', '急救'], ['户外运动', '赛事保障']],
      ['陈雨萱', '女', '13700137003', 'chenyuxuan@starlight.cn', '广州', '创想沙龙社', '讲师助理', ['教学', '课程设计'], ['沙龙培训', '展览演出']],
      ['赵子轩', '男', '13600136004', 'zhaozixuan@starlight.cn', '深圳', '星辰活动中心', '物资统筹', ['现场执行', '数据统计'], ['市集快闪', '户外运动']],
      ['刘思琪', '女', '13500135005', 'liusiqi@starlight.cn', '杭州', '西湖文创集', '展陈布置', ['陈列', '手工'], ['市集快闪', '展览演出']],
      ['张伟', '男', '13400134006', 'zhangwei@starlight.cn', '成都', '风行城市俱乐部', '安全领队', ['急救', '安全员'], ['户外运动', '赛事保障']],
      ['李娜', '女', '13300133007', 'lina@starlight.cn', '武汉', '创想沙龙社', '新媒体', ['摄影', '文案', '新媒体'], ['摄影打卡', '展览演出']],
      ['孙悦', '女', '13200132008', 'sunyue@starlight.cn', '南京', '星辰活动中心', '接待引导', ['礼仪', '主持'], ['社群聚会', '沙龙培训']],
      ['周航', '男', '13100131009', 'zhouhang@starlight.cn', '西安', '风行城市俱乐部', '运动领队', ['篮球', '带队'], ['户外运动']],
      ['吴敏', '女', '13000130010', 'wumin@starlight.cn', '重庆', '创想沙龙社', '主持', ['公众演讲', '策划'], ['沙龙培训']],
      ['郑凯', '男', '15900159011', 'zhengkai@starlight.cn', '天津', '星辰活动中心', '物流', ['仓储', '司机'], ['赛事保障']],
      ['黄蕾', '女', '15800158012', 'huanglei@starlight.cn', '长沙', '西湖文创集', '演艺统筹', ['音乐', '舞台'], ['展览演出']],
      ['邓丽', '女', '14100141023', 'dengli@starlight.cn', '南昌', '风行城市俱乐部', '成员', ['后勤'], []],
      ['曹阳', '男', '13999139924', 'caoyang@starlight.cn', '石家庄', '创想沙龙社', '成员', ['装卸'], ['市集快闪']],
    ];

    const insertVol = db.prepare(`INSERT INTO volunteers
      (id, name, gender, phone, email, city, org, title, skills, interests, status, joined_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const volIds: string[] = [];
    const now = Date.now();
    participants.forEach((v, i) => {
      const id = uid('v');
      volIds.push(id);
      const status = i === 12 ? 'pending' : i === 13 ? 'inactive' : 'active';
      const joined = new Date(now - (i * 9 + 5) * 86400000).toISOString();
      insertVol.run(id, v[0], v[1], v[2], v[3], v[4], v[5], v[6], JSON.stringify(v[7]), JSON.stringify(v[8]), status, joined);
    });

    db.prepare("UPDATE volunteers SET user_id = ? WHERE name = '林晓楠'").run(partUserId);
    const linId = volIds[0];

    const sampleQrSvg =
      'data:image/svg+xml;utf8,' +
      encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120"><rect width="120" height="120" fill="#fff"/><rect x="10" y="10" width="32" height="32" fill="#1e7b4f"/><rect x="78" y="10" width="32" height="32" fill="#1e7b4f"/><rect x="10" y="78" width="32" height="32" fill="#1e7b4f"/><text x="60" y="65" font-size="11" text-anchor="middle" fill="#131416">个人收款码</text></svg>',
      );
    db.prepare(
      `INSERT INTO volunteer_payout_accounts (id, volunteer_id, channel, account_no, account_name, qr_image_url)
       VALUES (?, ?, 'wechat', 'wx_linxiaonan', '林晓楠', ?),
              (?, ?, 'alipay', '13800138001', '林晓楠', NULL)`,
    ).run(uid('pa'), linId, sampleQrSvg, uid('pa'), linId);

    type SeedEv = {
      title: string;
      summary: string;
      category: string;
      location: string;
      city: string;
      dayOffset: number;
      hourStart: number;
      durationH: number;
      capacity: number;
      status: string;
      req: string;
      org: string;
      orgId: string;
      ownerId: string;
      requireKyc: number;
      lat: number;
      lng: number;
      radius: number;
      geofence: number;
      checkinReq: number;
      allowanceType: 'none' | 'fixed' | 'hourly';
      allowanceAmount: number;
      allowanceNote: string | null;
      methods: string[];
      createdOffsetMins: number;
    };

    const seedEvents: SeedEv[] = [
      {
        title: '奥森 10KM 城市夜跑补给与路线保障',
        summary: '负责 10km 折返点饮水补给分发与沿途安全指引，主办方提供交通与餐食补贴。',
        category: '赛事保障',
        location: '奥林匹克森林公园南门广场',
        city: '北京',
        dayOffset: 2,
        hourStart: 18,
        durationH: 3,
        capacity: 30,
        status: 'open',
        req: '穿运动鞋，需实名认证后报名并在现场完成地理围栏或扫码签到签退。',
        org: '风行城市俱乐部',
        orgId: orgClubId,
        ownerId: orgUserId,
        requireKyc: 1,
        lat: 40.0145,
        lng: 116.3924,
        radius: 300,
        geofence: 1,
        checkinReq: 1,
        allowanceType: 'fixed',
        allowanceAmount: 5000,
        allowanceNote: '主办方提供交通与晚餐补贴参考 ¥50/人，活动结束后由组织者直接转账或现金发放。',
        methods: ['wechat', 'alipay', 'cash'],
        createdOffsetMins: 5,
      },
      {
        title: '朝阳公园周末飞盘社群体验赛',
        summary: '面向零基础运动爱好者的草地飞盘热身赛与组队交流，欢迎自由报名。',
        category: '户外运动',
        location: '朝阳公园东门草坪',
        city: '北京',
        dayOffset: 2,
        hourStart: 19,
        durationH: 2,
        capacity: 24,
        status: 'open',
        req: '与夜跑赛事时段重叠，可用于体验同时间防冲突与多投互斥机制。',
        org: '星辰活动中心',
        orgId: orgMainId,
        ownerId: adminUserId,
        requireKyc: 0,
        lat: 39.9432,
        lng: 116.4827,
        radius: 250,
        geofence: 1,
        checkinReq: 1,
        allowanceType: 'none',
        allowanceAmount: 0,
        allowanceNote: null,
        methods: ['cash'],
        createdOffsetMins: 15,
      },
      {
        title: '产品与运营实战沙龙（第 18 期）',
        summary: '线下圆桌讨论与案例拆解，含茶歇交流与现场自由问答。',
        category: '沙龙培训',
        location: '中关村创业大街 3 号楼报告厅',
        city: '北京',
        dayOffset: 5,
        hourStart: 14,
        durationH: 3,
        capacity: 40,
        status: 'open',
        req: '关闭强制围栏限制，可直接一键导航到场并登记签到。',
        org: '星辰活动中心',
        orgId: orgMainId,
        ownerId: adminUserId,
        requireKyc: 0,
        lat: 39.9838,
        lng: 116.3068,
        radius: 200,
        geofence: 0,
        checkinReq: 0,
        allowanceType: 'none',
        allowanceAmount: 0,
        allowanceNote: null,
        methods: ['cash'],
        createdOffsetMins: 30,
      },
      {
        title: '张江当代艺术展现场引导与观众服务',
        summary: '负责展厅入口核验、展品动线提示与导览手册分发，按小时计发交通补贴。',
        category: '展览演出',
        location: '张江科学会堂 2F 展厅',
        city: '上海',
        dayOffset: 7,
        hourStart: 10,
        durationH: 5,
        capacity: 18,
        status: 'open',
        req: '普通话标准，需实名认证并在电子围栏内完成签到签退。',
        org: '风行城市俱乐部',
        orgId: orgClubId,
        ownerId: orgUserId,
        requireKyc: 1,
        lat: 31.1984,
        lng: 121.5945,
        radius: 200,
        geofence: 1,
        checkinReq: 1,
        allowanceType: 'hourly',
        allowanceAmount: 2000,
        allowanceNote: '按实际有效出勤时长提供交通餐补参考 ¥20/小时，活动结束由组织者直接转账。',
        methods: ['wechat', 'alipay'],
        createdOffsetMins: 45,
      },
      {
        title: '西湖周末文创市集摊位协理',
        summary: '协助市集开市前展位布置、导视牌摆放与客流引导。',
        category: '市集快闪',
        location: '西湖文化广场南侧',
        city: '杭州',
        dayOffset: 10,
        hourStart: 9,
        durationH: 4,
        capacity: 25,
        status: 'open',
        req: '熟悉现场流程者优先。',
        org: '星辰活动中心',
        orgId: orgMainId,
        ownerId: adminUserId,
        requireKyc: 0,
        lat: 30.2815,
        lng: 120.1631,
        radius: 300,
        geofence: 1,
        checkinReq: 1,
        allowanceType: 'fixed',
        allowanceAmount: 4000,
        allowanceNote: '含当日简餐与交通补贴参考 ¥40/次。',
        methods: ['wechat', 'cash'],
        createdOffsetMins: 60,
      },
      {
        title: '成都城市街拍与摄影打卡行（待平台审核）',
        summary: '专业摄影师带队城市建筑摄影扫街，等待平台管理员审核上架。',
        category: '摄影打卡',
        location: '天府广场文化公园入口',
        city: '成都',
        dayOffset: 14,
        hourStart: 9,
        durationH: 4,
        capacity: 15,
        status: 'pending_review',
        req: '自备相机或手机即可。',
        org: '风行城市俱乐部',
        orgId: orgClubId,
        ownerId: orgUserId,
        requireKyc: 0,
        lat: 30.6574,
        lng: 104.0658,
        radius: 200,
        geofence: 1,
        checkinReq: 1,
        allowanceType: 'none',
        allowanceAmount: 0,
        allowanceNote: null,
        methods: ['cash'],
        createdOffsetMins: 90,
      },
      {
        title: '海淀设计周闭幕交流场（已结束示范）',
        summary: '已完成扫码打卡签退并由组织者直接发放交通补贴的示范活动。',
        category: '社群聚会',
        location: '海淀区文化馆 3F 多功能厅',
        city: '北京',
        dayOffset: -4,
        hourStart: 9,
        durationH: 4,
        capacity: 12,
        status: 'finished',
        req: '已完成活动，可在后台查看《考勤与补贴核对清单》。',
        org: '风行城市俱乐部',
        orgId: orgClubId,
        ownerId: orgUserId,
        requireKyc: 0,
        lat: 39.9631,
        lng: 116.3082,
        radius: 200,
        geofence: 1,
        checkinReq: 1,
        allowanceType: 'fixed',
        allowanceAmount: 3000,
        allowanceNote: '交通补贴 ¥30/人，组织者直接发放。',
        methods: ['wechat', 'alipay', 'cash'],
        createdOffsetMins: 240,
      },
    ];

    const insertEvent = db.prepare(`INSERT INTO events
      (id, title, summary, description, category, location, city, start_at, end_at, capacity, cover_color, status,
       requirements, organizer, owner_user_id, organization_id, require_kyc, checkin_required, geofence_enabled,
       checkin_lat, checkin_lng, checkin_radius_m, checkin_qr_secret, allowance_type, allowance_amount, allowance_budget,
       allowance_note, allowed_payout_methods, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

    const insertReg = db.prepare(`INSERT INTO registrations
      (id, event_id, volunteer_id, status, checked_in_at, checked_out_at, hours, payout_method, checkin_method, checkout_method, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

    const insertHours = db.prepare(`INSERT INTO hours_records
      (id, volunteer_id, event_id, title, hours, date, type, note, registration_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);

    seedEvents.forEach((ev, idx) => {
      const id = uid('e');
      const start = new Date(now + ev.dayOffset * 86400000);
      start.setHours(ev.hourStart, 0, 0, 0);
      const end = new Date(start.getTime() + ev.durationH * 3600000);
      const createdAt = new Date(now - ev.createdOffsetMins * 60000).toISOString().replace('T', ' ').slice(0, 19);
      const budget =
        ev.allowanceType === 'fixed'
          ? ev.capacity * ev.allowanceAmount
          : ev.allowanceType === 'hourly'
            ? ev.capacity * ev.durationH * ev.allowanceAmount
            : 0;
      const qrSecret = randomBytes(16).toString('hex');

      insertEvent.run(
        id,
        ev.title,
        ev.summary,
        ev.summary,
        ev.category,
        ev.location,
        ev.city,
        start.toISOString(),
        end.toISOString(),
        ev.capacity,
        categoryColor(ev.category, db),
        ev.status,
        ev.req,
        ev.org,
        ev.ownerId,
        ev.orgId,
        ev.requireKyc,
        ev.checkinReq,
        ev.geofence,
        ev.lat,
        ev.lng,
        ev.radius,
        qrSecret,
        ev.allowanceType,
        ev.allowanceAmount,
        budget,
        ev.allowanceNote,
        JSON.stringify(ev.methods),
        createdAt,
        createdAt,
      );

      if (ev.status === 'finished') {
        for (let k = 0; k < 4; k++) {
          const vid = volIds[k];
          const regId = uid('r');
          const hours = ev.durationH;
          const ch = k % 2 === 0 ? 'wechat' : 'cash';
          insertReg.run(
            regId,
            id,
            vid,
            'approved',
            start.toISOString(),
            end.toISOString(),
            hours,
            ch,
            'geofence',
            'geofence',
            start.toISOString(),
          );
          insertHours.run(uid('h'), vid, id, ev.title, hours, start.toISOString().slice(0, 10), '活动', null, regId);
          db.prepare(
            `INSERT INTO allowance_disbursements
             (id, event_id, registration_id, volunteer_id, channel, amount, status, disbursed_by, disbursed_at, disburse_note, volunteer_confirmed_at)
             VALUES (?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, '组织者已现场/扫码直接发放', ?)`,
          ).run(uid('ad'), id, regId, vid, ch, ev.allowanceAmount, ev.org, end.toISOString(), end.toISOString());
        }
      } else if (ev.status === 'open' && idx < 4) {
        for (let k = 1; k <= 3; k++) {
          const vid = volIds[(idx * 4 + k) % (volIds.length - 2) + 1];
          insertReg.run(
            uid('r'),
            id,
            vid,
            k === 1 ? 'pending' : 'approved',
            null,
            null,
            0,
            ev.methods[0] ?? 'cash',
            null,
            null,
            new Date(now - k * 3600000).toISOString(),
          );
        }
      }
    });

    for (let i = 0; i < 6; i++) {
      insertHours.run(
        uid('h'),
        volIds[i],
        null,
        '活动安全与现场协作培训',
        2,
        new Date(now - (i + 2) * 86400000).toISOString().slice(0, 10),
        '培训',
        null,
        null,
      );
    }

    const announcements = [
      ['活动组织管理平台全新升级', '现已支持电子围栏与双模二维码签到、一键地图导航、行前日历提醒以及组织者入驻与实名核验机制。', 'info', 1, '管理员'],
      ['时间冲突与爽约信用规则', '同一时段最多同时保留 3 个待审核报名，通过后其余自动释放；近 90 天累计爽约 3 次将限制自助报名。', 'success', 0, '管理员'],
      ['关于资金零经手与点对点直付说明', '本平台为纯活动组织管理工具，不收取押金、不经手任何资金；活动补贴（如有）均由组织者与参与者直接转账或线下发放。', 'warning', 1, '陈组织者'],
    ];
    const insertAnn = db.prepare('INSERT INTO announcements (id, title, body, level, pinned, published, author) VALUES (?, ?, ?, ?, ?, 1, ?)');
    announcements.forEach((a) => insertAnn.run(uid('n'), a[0], a[1], a[2], a[3], a[4]));

    logActivity(db, 'system', '活动组织管理平台初始化完成', '系统');
  }).immediate();
}
