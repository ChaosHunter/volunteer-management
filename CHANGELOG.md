# Changelog

## 0.3.0 — 2026-12-02

组织化运营与现场执行版本：从“志愿者管理”扩展为“活动组织管理平台”。

### 新增

- 组织入驻与审核：组织资料、类型、审核状态、后台审核队列
- 实名认证（KYC）：提交/审核、人脸核验状态、参与前置校验
- 活动补贴与发放：固定/按时补贴、发放单、收款账户、参与者确认/争议
- 现场执行：二维码签到/签退、扫码核验、批量确认到场、爽约标记
- 活动审核与冲突检测：活动发布审核、时间冲突提示、地理围栏与地图选点
- 通知中心：站内通知、报名/审核/发放节点提醒
- 审计日志：关键管理操作留痕
- 活动分类管理、ICS 日历导出
- 登录页、后台侧栏、前台页脚增加 GitHub 源码入口

### 改进

- 报名、签到、时长、补贴数据模型与事务一致性
- 管理端与前台导航、权限与统计口径
- 新增依赖：jsqr、leaflet、qrcode

### 兼容

- 保留 0.2.0 数据库迁移路径；部署前备份 SQLite

## 0.2.0 — 2026-12-01

Multi-perspective review release: product, architecture/security, UI/UX and QA.

### Security & correctness

- Expiring HMAC session tokens; consistent httpOnly/SameSite cookie handling behind HTTPS proxies
- Hardened RBAC: volunteers can no longer delete others' hours, change their own status, or call admin APIs
- Input validation and consistent 400/401/403/404/409 responses across write APIs
- Draft/cancelled events and unpublished announcements no longer leak through public endpoints
- Transactional registrations, check-in/out and seeding; capacity races guarded with `BEGIN IMMEDIATE`
- Hours records are linked to their registration, so repeat check-out never edits unrelated manual records
- Compatible SQLite migrations and indexes for existing databases
- Baseline security response headers

### Product

- Empty-database bootstrap with `VMS_ADMIN_*` when the demo seed is skipped
- Capacity counts consistently include pending registrations
- Portal login return URLs, clearer sign-up/cancel/rejected/checked-in states
- Self-registration and rounding settings actually take effect
- Admin-only actions hidden from organizers; Chinese report status labels
- Corrected seed data and documented limitations

### UI/UX

- Responsive tables (card layout on mobile), charts redrawn at container size, single-accent styling
- Fixed 900px layout breakage and mobile overflow
- Keyboard/focus trapping for mobile nav and dialogs, skip links, Escape handling
- Accessible forms: labels, `aria-invalid`, `role="alert"`, focus states, larger touch targets
- Branded Chinese 404 and error states

### Tests & docs

- End-to-end smoke suite (`npm test`, Node built-in test runner)
- English README, deployment notes and corrected feature claims

## 0.1.0 — 2026-11-30

- Initial open-source release: volunteer, event, registration, check-in/out, hours, announcement, report and public portal flows with SQLite persistence.
