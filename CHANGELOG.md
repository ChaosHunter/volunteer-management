# Changelog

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
