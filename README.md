# 志愿者管理系统 · 星辰公益

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-15-black)](https://nextjs.org/)

[English](./README.en.md) | 简体中文

> Demo(将于2026.12.31下线)：[volunteer-management](http://120.48.175.193:2346/portal)
<img width="1858" height="966" alt="image" src="https://github.com/user-attachments/assets/4c915cd2-ba48-4c1e-97f7-f260226c02bd" />

一个高质感、可离线运行的**全栈活动组织管理平台**。管理志愿者、活动、报名、现场签到/签退、志愿时长、公告与报表，并提供实时工作台。

> 仓库内的示例数据均为虚构，仅用于演示。

> 单体架构 · TypeScript · Next.js 15 App Router + React 19 · SQLite（better-sqlite3）· 纯 CSS 设计系统 · 手写 SVG 图表 · 无第三方 UI/图表库 · 无外部遥测。

---

## 快速开始

```bash
npm install
npm run dev      # 开发模式 http://localhost:3000
# 或
npm run build && npm run start   # 生产模式
```

首次启动自动创建 `data/vms.sqlite`、建表并载入**示例数据**（24 名志愿者、12 场活动、报名/时长/公告等，所有总数从明细累加）。无需联网即可运行（界面字体在联网时从 Google Fonts 加载，离线回退系统字体）。

### 空库启动（真实使用）

不加载示例数据时，用 `VMS_SKIP_SEED=1` 启动；系统会创建一个可登录的管理员账号：

```bash
VMS_SKIP_SEED=1 \
VMS_ADMIN_EMAIL="admin@your-org.org" \
VMS_ADMIN_PASSWORD="请替换为强密码" \
npm run start -- -p 3000 -H 127.0.0.1
```

未设置 `VMS_ADMIN_EMAIL` / `VMS_ADMIN_PASSWORD` 时回退为 `admin@vms.local` / `admin123`，仅适合本地验证。空库中没有志愿者和活动，可从后台“志愿者 / 发起活动”开始录入。

### 演示账号（仅用于本地演示，密码固定，请在真实部署中使用空库启动）

| 邮箱 | 密码 | 角色 |
| --- | --- | --- |
| `admin@vms.local` | `admin123` | 管理员 |
| `organizer@vms.local` | `organizer123` | 组织者 |
| `volunteer@vms.local` | `volunteer123` | 志愿者 |

环境变量见 `.env.example`（复制为 `.env.local`）。务必在生产设置 `VMS_SECRET`。

---

## 功能

- **工作台**：志愿者数 / 累计时长 / 报名中活动 / 待审核 KPI（分隔条，无图标、不重复）、近 12 月时长趋势、活动分类、志愿者状态、时长排行、即将开始、最近动态、一键待审核/发起活动。
- **志愿者**：搜索、状态筛选、头像、技能/兴趣、状态机、累计时长、新增/编辑/删除、详情页（报名与时长）。
- **活动**：分类、时间、地点、名额、状态、搜索筛选、新建/编辑、详情页。
- **报名管理**：待审核队列、通过/拒绝、**签到 / 签退**、时长自动计算（0.5h 取整）并入账、名额上限、防重复报名、为志愿者报名。
- **时长记录**：明细、类型、**手动登记**、导出 CSV。
- **公告**：发布、类型、置顶、删除。
- **报表**：KPI、趋势、分类、状态、排行、明细、**导出 CSV**。
- **设置**：组织信息（显示在后台、前台导航与报表）、自助报名开关、账户概览、安全说明（持久化）。
- **志愿者前台（公开）`/portal`**：首页招募 + **活动大厅**（搜索/分类、名额、状态）+ **活动详情 + 一键报名/取消** + **志愿者自助注册** + **我的空间**（我的报名 + 我的时长 + 取消报名）。公开浏览，**报名需登录**；与后台管理分离。
- **鉴权 + RBAC**：scrypt 密码哈希 + HMAC 签名 httpOnly Cookie；管理员 / 组织者 / 志愿者；服务端路由保护 + API 权限。
- **真实持久化**：SQLite，外键级联，WAL，事务化种子，`activity` 动态流。

---

## 技术栈与架构

```
app/                 Next.js App Router
  layout.tsx         根布局 + 字体
  page.tsx           / -> /dashboard 或 /login
  login/page.tsx     登录
  (app)/             受保护路由组（layout 校验会话，注入 Shell）
    dashboard/ volunteers/ events/ registrations/ hours/ announcements/ reports/ settings/   # 后台 (app)
  portal/            志愿者前台（公开）：首页 / events / events/[id] / register / my
  api/               REST Route Handlers（auth / volunteers / events / registrations / hours / announcements / stats / settings）
  api/portal/        前台 API：register（自助注册）/ signup-event（报名）/ cancel-registration（取消）
components/          Panel Kpi Charts Shell Avatar Pill Icon VolunteerForm EventForm ...
lib/
  db.ts              better-sqlite3 连接 + migrate + 事务化种子 + uid + logActivity
  schema (in db)     users volunteers events registrations hours_records announcements activity settings
  stats.ts           KPI / 趋势 / 分布 / 排行（SQL 聚合）
  auth.ts            会话签名 / getSession          password.ts  scrypt
  types.ts roles.ts format.ts api.ts api-helpers.ts
```

**为什么这样选**：单体 Next.js 全栈 + 本地 SQLite，零外部服务、离线可跑、一条命令启动，部署简单；服务端组件直读 DB 做首屏、客户端组件做交互；REST API 与前端解耦，可被脚本复用；纯 CSS token + 手写 SVG 图表，无重型 UI/图表依赖、体积小、样式可控。

### 数据模型

`users` · `volunteers(skills/interests=JSON, user_id→users)` · `events` · `registrations(UNIQUE(event,volunteer))` · `hours_records` · `announcements` · `activity` · `settings(key/value)`。
时长总数**实时从 `hours_records` 聚合**；活动时长由签退自动写入，培训等非活动时长可在后台手动登记。

---

## 设计

界面采用 **framed-sheet** 风格：淡色 L 框 + 白色工作台、标签式侧边栏、单一 teal 强调色、IBM Plex Sans 字体，数字统一 `tabular-nums` 右对齐。

- **布局**：淡色 L 框 + 白色工作台（inset 8、radius 16、1px 边无阴影）、标签侧边栏 228px、24px 间距、卡片 8px、控件 6px、手机折叠侧边栏。
- **色**：真中性 `#f9fbfc/#fff`、墨 `#131416`、muted `#5d5f60`、**单一 teal `#1b6c80`**（数据 + 一个控件）、状态色仅给状态、浅底深字药丸；不使用渐变、玻璃、彩色图标块、彩虹图、emoji、斑马纹。
- **字**：单一 grotesk **IBM Plex Sans**、22 标题 / 28 KPI / 14 正文 / 12 meta、句首大写、**所有数字 tabular-nums + 右对齐**、缺失值灰短横、真零印 0。
- **KPI**：一个分隔条、无图标、标签在值上、命名基线窗口、delta 说好坏、零/无变化灰。
- **图表**：单色、直线、方角柱、3-5 淡网格、无 y 轴线、单系列无图例、诚实空态、accent 在主数据。
- **表格**：12px 灰表头、无填充带、行规则 1px、无斑马、一状态/一操作、截断、空/加载/错误保留框架。
- **状态与可访问性**：每个块覆盖空/零/加载/错误态，控件有 hover/focus/disabled，键盘可达，支持 `prefers-reduced-motion`。

---

## 部署

```bash
npm ci
npm run build
VMS_SECRET="$(openssl rand -hex 32)" npm run start -- -p 3000 -H 0.0.0.0
```

生产环境建议用 systemd / pm2 守护进程，前置 Nginx 或 Caddy 提供 HTTPS。数据保存在 `data/`（SQLite），备份该目录即可。

---

## 诚实边界

- **示例数据均为虚构**，仅用于演示，需替换为真实数据（见 `lib/db.ts` `seedIfEmpty`）；真实使用建议用 `VMS_SKIP_SEED=1` 空库启动。
- **鉴权为演示级**（本地 scrypt + 签名 Cookie）；生产请接入正式身份提供商、启用 HTTPS、设 `VMS_SECRET`、最小权限，并替换默认管理员密码。
- 单实例 SQLite；多机/高并发请换 Postgres（保留 `lib/db.ts` 聚合 SQL 与 API 不变）。
- 暂无自助修改密码 / 找回密码界面；演示账号密码固定，生产请接入正式身份提供商或通过运维脚本重置。
- 时长按签到/签退差计，0.5h 取整；重签退更新不重复计。
- 无离线 PWA / 实时推送 / 国际化（界面为中文）。

---

## 开源协议

[MIT](./LICENSE) © 2026 ChaosHunter

