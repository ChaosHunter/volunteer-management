# Volunteer Management System · Starlight Charity

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-15-black)](https://nextjs.org/)

[简体中文](./README.md) | English

> Demo(Until 2026.12.31)：[volunteer-management](http://120.48.175.193:2346/portal)
<img width="1858" height="966" alt="image" src="https://github.com/user-attachments/assets/3aac8351-de9c-4f25-9752-0275b3375a9c" />

A polished, offline-capable **full-stack activity organization platform**. It covers volunteers, events, sign-ups, on-site check-in/check-out, service hours, announcements and reports, with a live dashboard.

> All sample data in this repository is fictional and intended for demonstration only.

> Monolith · TypeScript · Next.js 15 App Router + React 19 · SQLite (better-sqlite3) · pure CSS design system · hand-written SVG charts · no third-party UI/chart libraries · no external telemetry.

---

## Quick start

```bash
npm install
npm run dev      # development mode at http://localhost:3000
# or
npm run build && npm run start   # production mode
```

On first launch the app creates `data/vms.sqlite`, applies the schema and loads **sample data** (24 volunteers, 12 events, registrations, service hours, announcements, etc.; every total is aggregated from detail rows). It works without network access (the UI font is loaded from Google Fonts when online and falls back to system fonts offline).

### Empty database (real use)

To start without sample data, run with `VMS_SKIP_SEED=1`; the app creates a login-capable admin account:

```bash
VMS_SKIP_SEED=1 \
VMS_ADMIN_EMAIL="admin@your-org.org" \
VMS_ADMIN_PASSWORD="replace-with-a-strong-password" \
npm run start -- -p 3000 -H 127.0.0.1
```

Without those two variables it falls back to `admin@vms.local` / `admin123` for local evaluation only. An empty database has no volunteers or events; add them from the back office.

### Demo accounts (local demos only; passwords are fixed)

| Email | Password | Role |
| --- | --- | --- |
| `admin@vms.local` | `admin123` | Admin |
| `organizer@vms.local` | `organizer123` | Organizer |
| `volunteer@vms.local` | `volunteer123` | Volunteer |

See `.env.example` for environment variables (copy it to `.env.local`). Always set `VMS_SECRET` in production.

---

## Features

- **Dashboard**: volunteer count / total hours / open events / pending approvals as KPIs (single divider, no icons, no duplication), 12-month hours trend, event categories, volunteer status, hours leaderboard, upcoming events, recent activity, and one-click access to pending approvals or creating an event.
- **Volunteers**: search, status filters, avatars, skills/interests, status transitions, total hours, create/edit/delete, and a detail page (registrations and hours).
- **Events**: category, time, location, capacity, status, search and filters, create/edit, and a detail page.
- **Registrations**: pending queue, approve/reject, **check-in / check-out**, automatic hour calculation (rounded to 0.5 h) and crediting, capacity limits, duplicate prevention, and signing up volunteers on their behalf.
- **Hours records**: detail list, type, **manual entry**, and CSV export.
- **Announcements**: publish, type, pin and delete.
- **Reports**: KPIs, trends, categories, status, leaderboard, details, and **CSV export**.
- **Settings**: organization info (shown in the back office, portal navigation and reports), self sign-up toggle, account overview and security notes (persisted).
- **Public volunteer portal `/portal`**: recruitment landing page + **event hall** (search/category, capacity, status) + **event details with one-click sign-up/cancel** + **volunteer self-registration** + **My Space** (my registrations, my hours, cancel a registration). Browsing is public; **signing up requires login**. Kept separate from the admin back office.
- **Auth + RBAC**: scrypt password hashing + HMAC-signed httpOnly cookies; admin / organizer / volunteer; server-side route protection + API authorization.
- **Real persistence**: SQLite with foreign-key cascades, WAL, transactional seeding, and an `activity` feed.

---

## Stack & architecture

```
app/                 Next.js App Router
  layout.tsx         root layout + fonts
  page.tsx           / -> /dashboard or /login
  login/page.tsx     login
  (app)/             protected route group (layout validates the session and injects Shell)
    dashboard/ volunteers/ events/ registrations/ hours/ announcements/ reports/ settings/   # back office
  portal/            public volunteer portal: home / events / events/[id] / register / my
  api/               REST Route Handlers (auth / volunteers / events / registrations / hours / announcements / stats / settings)
  api/portal/        portal APIs: register (self sign-up) / signup-event / cancel-registration
components/          Panel Kpi Charts Shell Avatar Pill Icon VolunteerForm EventForm ...
lib/
  db.ts              better-sqlite3 connection + migrate + transactional seed + uid + logActivity
  schema (in db)     users volunteers events registrations hours_records announcements activity settings
  stats.ts           KPIs / trends / distributions / leaderboard (SQL aggregates)
  auth.ts            session signing / getSession          password.ts  scrypt
  types.ts roles.ts format.ts api.ts api-helpers.ts
```

**Why this shape**: a single Next.js monolith plus local SQLite means zero external services, offline operation, one-command startup and simple deployment. Server Components read the database directly for first paint; Client Components handle interaction. The REST API is decoupled from the front end and can be reused by scripts. Pure CSS tokens and hand-written SVG charts keep the bundle small and the styling fully controllable, with no heavy UI or charting dependencies.

### Data model

`users` · `volunteers(skills/interests=JSON, user_id→users)` · `events` · `registrations(UNIQUE(event,volunteer))` · `hours_records` · `announcements` · `activity` · `settings(key/value)`.

Total hours are **aggregated from `hours_records` in real time**; activity hours are written automatically on check-out, while training and other non-activity hours can be entered manually in the back office.

---

## Design

The interface follows a **framed-sheet** style: a pale L-shaped frame around a white workspace, a tab-style sidebar, a single teal accent, and IBM Plex Sans with all numbers in `tabular-nums` and right-aligned.

- **Layout**: pale L frame + white workspace (inset 8, radius 16, 1px border, no shadow), 228px tab sidebar, 24px spacing, 8px cards, 6px controls, sidebar collapses on mobile.
- **Color**: true neutrals `#f9fbfc/#fff`, ink `#131416`, muted `#5d5f60`, **a single teal `#1b6c80`** (data + one control), status colors only for status, light pills with dark text; no gradients, glassmorphism, colored icon blocks, rainbow charts, emoji or zebra stripes.
- **Type**: a single grotesk, **IBM Plex Sans**; 22 titles / 28 KPIs / 14 body / 12 meta; sentence case; **all numbers tabular-nums and right-aligned**; missing values as a grey dash; a true zero prints as 0.
- **KPIs**: one divider, no icons, label above value, named baseline window, delta states whether the change is good or bad, grey for zero/no change.
- **Charts**: monochrome, straight lines, square-cornered bars, 3–5 faint gridlines, no y-axis line, single series without a legend, honest empty states, accent on the primary data.
- **Tables**: 12px grey headers, no filled bands, 1px row rules, no zebra stripes, one status and one action per row, truncation, and empty/loading/error states that keep the frame.
- **States & accessibility**: every block covers empty/zero/loading/error states; controls have hover/focus/disabled states; keyboard accessible; respects `prefers-reduced-motion`.

---

## Deployment

```bash
npm ci
npm run build
VMS_SECRET="$(openssl rand -hex 32)" npm run start -- -p 3000 -H 0.0.0.0
```

In production, run it under systemd or pm2 and put Nginx or Caddy in front for HTTPS. Data lives in `data/` (SQLite); backing up that directory is enough.

---

## Honest limitations

- **All sample data is fictional** and for demonstration only; replace it with real data (see `seedIfEmpty` in `lib/db.ts`); for real use, start with an empty database via `VMS_SKIP_SEED=1`.
- **Authentication is demo-grade** (local scrypt + signed cookies). For production, integrate a proper identity provider, enable HTTPS, set `VMS_SECRET`, follow least privilege and replace the default admin password.
- Single-instance SQLite; for multiple machines or high concurrency, switch to Postgres (the aggregate SQL in `lib/db.ts` and the API can stay the same).
- There is no self-service password change or reset screen; demo passwords are fixed. For production, integrate a proper identity provider or reset credentials with an operations script.
- Hours are the difference between check-in and check-out, rounded to 0.5 h; re-checking out updates the record without double-counting.
- No offline PWA, real-time push or internationalization (the UI is in Chinese).

---

## License

[MIT](./LICENSE) © 2026 ChaosHunter
