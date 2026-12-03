# Kupon Undian Berhadiah

Web application for a reusable, auditable prize-draw coupon system. The first
database-backed workflow is event management; coupon import, prize management,
and live drawing are subsequent implementation phases.

The architecture and business rules are documented in
[`kupon-undian-berhadiah-technical-blueprint.md`](../kupon-undian-berhadiah-technical-blueprint.md).

## Requirements

- Node.js 22+
- npm
- PostgreSQL 16+
- No public registration; an administrator creates internal accounts

## Local setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env.local`.

3. Configure `DATABASE_URL`, `APP_URL`, and `AUTH_URL` (the latter should end
   with `/api/auth`). Generate a secret and put the resulting value in
   `AUTH_SECRET`:

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
   ```

4. Apply migrations, create the first administrator, and start the application:

   ```bash
   npm run db:migrate
   npm run db:seed-admin
   npm run dev
   ```

`db:seed-admin` prompts for the initial SUPER_ADMIN email and name. Enter a
password of at least 12 characters when prompted; password input is hidden.
The bootstrap command only works if no SUPER_ADMIN exists. If the email
matches an existing user, that account is promoted and given the new password;
otherwise a new account is created. Sign in at
[http://localhost:3000/login](http://localhost:3000/login). Administrators can
create and manage internal accounts from the Pengguna page. There is no public
registration.

When using Docker Compose, set `AUTH_URL` and `AUTH_SECRET` in the shell or a
Compose `.env` file before starting the app; `AUTH_URL` must be the public app
URL ending in `/api/auth`. Compose does not automatically load `.env.local`.
Do not use a committed or shared secret in production.

## Implemented

- Auth.js Credentials login against PostgreSQL users, scrypt password hashes,
  login rate limiting, role-aware sessions, and audit records;
- initial SUPER_ADMIN bootstrap and administrator-managed accounts;
- persisted event creation, search, detail, settings, and archival;
- per-event RANDOM/HYBRID settings, Hiburan-only balanced-block policy,
  animation settings, and server-validated readiness before event lock;
- CSV/XLSX coupon import with automatic `NOMOR KUPON` and `NAMA PEMBELI`
  column detection, column mapping, duplicate/format validation, optional
  block assignment, preview, transactional confirmation, coupon list, and
  audit records. Legacy `.xls` files must be saved as `.xlsx` first;
- prize CRUD with extensible categories, tiers, draw order, status, explicit
  quantity-backed prize slots, and prize configuration checks in event
  readiness;
- server-side RANDOM and Hiburan-only HYBRID draw selection with prize-slot
  resolution, eligibility filtering, secure randomness, transactional
  persistence, idempotency, and audit snapshots;
- transactional draw lifecycle endpoints for confirm, reject, and finalize,
  with lifecycle concurrency checks, audited rejection details, winner creation
  only at finalization, and rejected-coupon exclusion for redraws of the same
  prize slot;
- database-backed operator console with eligible-pool counts, sequential prize
  slots, persisted selected-result recovery, and role-protected draw controls;
- read-only presentation screens with rolling digit reveals, fullscreen mode,
  and lightweight polling for selected, confirmed, rejected, and finalized
  draw states;
- event results with finalized winners separated from rejected draws,
  completion preflight and transactional event closure, plus CSV and
  multi-sheet XLSX result exports from one canonical dataset;
- official printable/PDF results for completed events and admin-only,
  reason-required winner cancellation and completed-event reopening for
  same-slot redraws with transactional audit records;
- completed-event archiving with server-side authorization, audit history,
  retained read-only results/exports/print, and no unarchive workflow;
- authenticated, read-only dashboard with server-side aggregate event,
  coupon, winner, archive, and recent-event statistics;
- transactional event/configuration writes with audit-log entries;
- PostgreSQL schema and Drizzle migrations.

Only completed events can be archived; archiving is audited and makes the event
read-only while keeping its results, exports, print view, and audit history
available. There is no unarchive or hard-delete workflow. Locked or running
events cannot be edited or archived. Event date/time input is stored as WIB
(`Asia/Jakarta`). Coupon import previews are staged until confirmed; confirmed
valid rows and audit records are saved atomically. Import files are limited to
5 MB and 25,000 data rows. Apply the latest migration with
`npm run db:migrate` after updating the application. Operator console actions
are available to SUPER_ADMIN, ADMIN, and OPERATOR accounts; presentation pages
are read-only and poll for updates every three seconds while visible. Rolling animation is
visual only; the selected coupon is persisted before the reveal starts.

## Database

```bash
npm run db:generate
npm run db:migrate
npm run db:studio
```

Review generated migration SQL before applying it to production.

## Quality checks

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

Database-backed integration tests use `.env.local` and clean up their fixtures.
They cover draw-engine behavior, completion guards, and the end-to-end event
lifecycle through archived read-only behavior. On PowerShell, run them with:

```powershell
$env:DRAW_ENGINE_INTEGRATION_TESTS = "1"
npm run test:integration
```
