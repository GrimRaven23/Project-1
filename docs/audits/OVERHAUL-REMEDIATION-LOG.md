# Overhaul Remediation Log

Living record of every issue found during the full-system overhaul, its fix,
files touched, verification, and status. Ordered by discovery.

Priority key: **P0** login/security/data-loss/build · **P1** RBAC/customers/DB integrity ·
**P2** core workflows/information completeness · **P3** UX/perf/observability · **P4** optional

---

## REM-OH-001 — All data lost on restart (in-memory store) — P0

- **Issue:** `src/core/storage/database.ts` held every customer, case, contact,
  site, user and audit entry in process-memory `Map`/arrays. Zero persistence
  calls. `docker-compose.yml` advertised Postgres + Redis that the app never
  connected to (no driver in dependencies). Any restart = total data loss.
- **Fix:** SQL persistence layer behind one query interface:
  - `src/core/storage/connection.ts` — backend selection (`DATABASE_URL` → `pg`;
    unset → file-backed PGlite under `.data/pglite`), migration runner,
    `withTransaction()`, production fail-fast without `DATABASE_URL`.
  - `src/core/storage/migrations.ts` — idempotent DDL tracked in
    `schema_migrations`; UNIQUE `siren_or_vat`/`case_number`, FK
    `cases.customer_id`, CASCADE contacts/sites, CHECK constraints on physical
    counts, append-only `audit_log` (SQL rules block UPDATE/DELETE).
  - `src/core/storage/database.ts` — async repository, optimistic concurrency
    enforced inside a transaction.
  - `src/core/audit/audit-logger.ts` — audit events persisted to `audit_log`.
  - Async ripple: `ApiGuard.authenticate/verifyAccess/canAccessCustomer` and
    all 23 API routes now `await`.
  - `next.config.mjs` — `serverExternalPackages: ["@electric-sql/pglite","pg"]`
    (bundling broke PGlite's `import.meta.url` WASM resolution → runtime
    `ERR_INVALID_ARG_TYPE`).
- **Files:** storage/audit/security/api layers, `next.config.mjs`,
  `.gitignore` (`.data/`), `.env.example`, `docs/DATABASE.md`.
- **Tests:** `src/core/storage/persistence.test.ts` (9 tests: migration apply,
  seed idempotency, SQL round-trip, UNIQUE reject, orphan-case FK reject,
  stale-writer concurrency reject, audit tamper neutered, audit filters,
  case-insensitive search).
- **Verification (executed):** create customer → kill server → restart →
  probe present (`PROBE_SURVIVED=True`); duplicate VAT → 409 from DB
  constraint; `.data` survived process death (1,014 files / 40 MB).
- **Status:** **FIXED** — commit `8bf5b4c`.

## REM-OH-002 — "Login does not work" — root cause found, environmental — P0 (closed)

- **Issue:** reported as a broken login.
- **Root cause (reproduced):** orphaned `next dev` process held :3000 while a
  second server fell forward to :3001; both shared one `.next`. The orphan
  served stale HTML referencing rewritten chunk URLs → all client JS 404'd
  (`text/plain` MIME) → React never hydrated → login form had no handlers →
  native GET submit to `/login?`. Against a healthy server, login worked
  (POST 200 + redirect) in a real browser and via API.
- **Fix:** orphan killed; login verified working. The *hazard class* remains
  open as F-DX-01 (see below).
- **Verification:** browser login → 200 → redirect to `/`; API login → 200 with
  role payload; login after persistence migration → 200.
- **Status:** **CLOSED (not an application defect)** — audit §4 has the full
  reproduction record.

## REM-OH-003 — Email subsystem absent entirely — P1

- **Issue:** no `nodemailer`, no SMTP client, no templates, no notification
  abstraction anywhere ("localhost email broken" = feature never existed).
- **Fix:** `src/core/notifications/` — `types.ts` (event union; SECURITY_SENSITIVE
  fields impossible to carry), `templates.ts` (pure FR/EN rendering),
  `channels.ts` (SMTP via nodemailer + capture channel),
  `email-config.ts` (env-separated validation), `notifier.ts`
  (`notify(user, event)`; never throws into business flows). Wired into
  expert-request POST (domain specialists) and PUT (requesting commercial,
  client-safe recommendation only). Mailpit added to docker-compose;
  README + `.env.example` document the mailbox URL.
- **Fix detail:** dev defaults to `127.0.0.1:1025` — `dns.lookup('localhost')`
  timed out on this machine while the port itself was reachable; the IP
  literal skips the resolver.
- **Tests:** `src/core/notifications/notifier.test.ts` (13 tests: FR/EN rendering,
  internalNotes exclusion, invitation URL, config validation incl. production
  fail-loud and half-set credential pair, notify orchestration with injected
  channels, broken-channel resilience).
- **Verification (executed):** expert request → 2 messages in Mailpit
  (`http://localhost:8025`), correct recipients/subject/body, UTF-8 intact
  (`BODY_HAS_CORRUPTION=false`, `demandé votre` decoded correctly).
- **Status:** **FIXED** — commit `f2baf8b`.

## REM-OH-004 — F-DX-01: dev-server shared-state hazards — P1 (open)

- **Issue:** `next dev` silently falls forward to another port when :3000 is
  taken, while a second server can rewrite the same `.next`. Observed twice:
  (a) orphaned server served dead chunks → "broken login"; (b) `npm run build`
  during a live `npm run dev` clobbered `.next` →
  `Cannot find module './chunks/vendor-chunks/next.js'`.
- **Fix direction:** single-instance guard (lockfile or preflight port check),
  separate `distDir` for builds, or a documented stop-first workflow +
  DX warning in `npm run dev`.
- **Status:** **OPEN** — documented in audit §6.

## REM-OH-005 — Decorative notification Bell (fake counter) — P3 (open)

- **Issue:** navbar Bell renders hardcoded `animate-ping` dots with no backing
  data — violates "all dashboard information must come from real data".
- **Fix direction:** real in-app notifications (table + `notify()` fan-out +
  unread badge) or remove the decoration.
- **Status:** **OPEN** — audit §6 F-UX-03.

---

## Verified gate state (as of REM-OH-003)

| Gate | Result |
|---|---|
| `tsc --noEmit` | 0 errors |
| `eslint --max-warnings=0` | 0 warnings |
| Vitest | 52/52 (6 files) |
| Custom business-rule harness | 26/26 |
| `next build` | exit 0 |
| Live login | 200 (browser + API) |
| Live restart persistence | probe survived |
| Live local email | 2 messages in Mailpit |
