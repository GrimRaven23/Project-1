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
  `.gitignore` (`.data/`), `.env.example`, `docs/data/DATABASE.md`.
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
  **Third instance (2026-10-24, E2E):** on a cold dev compile the HTML is
  served before the chunks finish; a click on "Se Connecter" in that window
  performs a native `GET /login?` form submit (no JS handler). The E2E helper
  now waits for a client-rendered marker (`e2e/helpers.ts`), but a human can
  hit the same race on first page load.
- **Fix direction:** single-instance guard (lockfile or preflight port check),
  separate `distDir` for builds, or a documented stop-first workflow +
  DX warning in `npm run dev`.
- **Status:** **MITIGATED** — `scripts/dev-guard.mjs` (commit `28f665c`)
  now fail-closes both destructive paths: `npm run dev` refuses to start when
  a dev port is already in use (blocks the silent-fork/shared-`.next` case),
  and `npm run build` refuses while any dev port is live (blocks the clobber
  case). Both refusals were executed and verified; a documented
  `TELCO_SKIP_DEV_GUARD=1` escape hatch remains for unrelated port owners.
  Residual risk: two servers started via the escape hatch can still collide.

## REM-OH-006 — Expert triage queue was a dead end (unassigned requests) — P1

- **Issue (found by the new E2E journey, not by unit tests):**
  `ApiGuard.canAccessCase` widened case visibility to specialists only when
  they were **already named** as `assignedExpertUserId` on a request. But
  `/api/experts` shows specialists every OPEN request in a domain they are
  qualified in **before any assignment**. Result: a freshly created escalation
  was visible in the queue, yet every case read and the response PUT returned
  404 `Case not found` (verified live: expert saw 0 cases, `PUT → 404`). The
  first specialist to ever receive a new escalation could never answer it.
  The seed data hid this because its single seeded request is already
  `IN_PROGRESS` with an assigned expert.
- **Fix:** `canAccessCase` additionally grants specialists access when the
  case carries an **unassigned** request whose `domain` passes
  `RbacGuard.canAccessDomainExpertise(role, domain)` — the exact predicate the
  queue already uses, so visibility and actionability cannot diverge. The
  grant stays gated on `expert_requests:respond`, so commercial agents gain
  nothing; a telephony specialist still cannot open a firewall case.
- **Files:** `src/core/security/api-guard.ts`, regression test in
  `api-guard.test.ts` ("grants a specialist access to an UNASSIGNED request
  in their qualified domain": positive for matching domain, negative for a
  foreign domain and for a commercial agent).
- **Verification (executed):** expert now lists 2 cases (was 0); expert PUT →
  200 `COMPLETED`; commercial GET contains the client-safe recommendation and
  does **not** contain the internal-notes sentinel.
- **Status:** **FIXED** — commit `76eb098`.

## REM-OH-007 — F-TEST-01: zero E2E coverage — P1

- **Issue:** no Playwright dependency, no specs; the four required journeys
  (login, customer, case, expert flow) plus local email were unproven.
- **Fix:** `playwright.config.ts` (serial, workers=1; reuses the local :3000
  server, starts its own under CI) + `e2e/` journeys:
  `login.spec.ts` (5), `customer.spec.ts` (3), `case.spec.ts` (3),
  `expert-flow.spec.ts` (4), `email.spec.ts` (1, Mailpit). Harness details:
  hydration wait (see REM-OH-004), `vitest.config.ts` scoping so vitest stops
  collecting `e2e/*.spec.ts`, `test:e2e` scripts, CI job with a Mailpit
  service container (the email journey runs in CI rather than skipping).
- **Verification (executed):** `npx playwright test` → **16/16 passed**.
- **Status:** **FIXED** — commit `76eb098`.

## REM-OH-005 — Decorative notification Bell (fake counter) — P3 (open)

- **Issue:** navbar Bell renders hardcoded `animate-ping` dots with no backing
  data — violates "all dashboard information must come from real data".
- **Fix direction:** real in-app notifications (table + `notify()` fan-out +
  unread badge) or remove the decoration.
- **Status:** **FIXED** — the fake Bell + ping dots were removed in commit
  `28f665c` with a code comment explaining why (no notifications feed exists;
  email is the notification channel). A real bell can return when a
  notifications endpoint exists.

## REM-OH-008 — F-OPS-01: no readiness probe — P2

- **Issue:** only `/api/health/liveness` existed (and it hardcoded
  `version: "1.0.0"`, which had already drifted from the SemVer source of
  truth). Nothing answered "can this instance serve traffic?", so the app
  could not be operated behind an orchestrator.
- **Fix:** new `GET /api/health/ready` — live `SELECT 1` on the resolved
  backend + migration-coverage check (`schema_migrations` vs `MIGRATIONS`),
  per-component timings, HTTP **503** on any failure, `force-dynamic` (never
  cached), detail limited to short non-sensitive reasons (no DSN/hostnames).
  Liveness now reads `version` from `package.json`.
- **Verification (executed):** live `GET /api/health/ready` →
  `200 {"status":"ready","backend":"pglite","checks":{"database":{"ok":true},"migrations":{"ok":true,"detail":"1 applied"}}}`;
  liveness → 200 with `version:"1.0.0"` sourced from package.json. The 503
  branch is code-reviewed but not live-executed (forcing a DB failure would
  require tearing down the running dev database).
- **Status:** **FIXED (200 path live-verified; 503 path by inspection)** —
  commit `28f665c`.

## REM-OH-009 — F-SEC-01: no CSP, no HSTS — P2

- **Issue:** responses carried X-Frame-Options/nosniff/Referrer-Policy but no
  Content-Security-Policy and no Strict-Transport-Security.
- **Fix:** `next.config.mjs` now emits a CSP on every response. Policy is
  shaped by evidence, not copy-paste: grep proved the codebase loads **zero**
  external URLs (no `<img src>`, no `next/font`, no `dangerouslySetInnerHTML`),
  so everything is `'self'`-origin with `object-src 'none'`,
  `frame-ancestors 'none'`, `base-uri/form-action 'self'`. Environment-aware:
  dev adds `'unsafe-eval'` + `ws:/wss:` (HMR keeps working) and omits
  HSTS/`upgrade-insecure-requests`; production adds
  `Strict-Transport-Security: max-age=31536000; includeSubDomains` +
  `upgrade-insecure-requests`. Known limitation, documented not hidden:
  Next's inline RSC bootstrap scripts force `'unsafe-inline'` in `script-src`;
  nonce-based strict CSP is a tracked follow-up (middleware plumbing) because
  a half-implemented nonce policy would blank the app.
- **Verification (executed):** headers observed live on `GET /login` (CSP
  present with the dev branch; HSTS absent in dev as designed); **8/8 Playwright
  journeys re-run green under the CSP** — the policy provably does not break
  login, dashboard, modals, or API calls. Production branch (HSTS +
  upgrade-insecure-requests) is config-only: `next start` requires
  `DATABASE_URL` (fail-closed production startup) and no local Postgres
  exists, so it is unverified live.
- **Status:** **FIXED (dev branch live-verified; prod branch config-verified
  only)** — commit `28f665c`.

## REM-OH-010 — F-UX-01: dashboard requested a queue it could not read — P3

- **Issue:** `src/app/page.tsx` fetched `/api/experts` unconditionally on
  every dashboard load. That endpoint requires `expert_requests:view_queue`,
  so every commercial session produced a guaranteed **403** on each visit
  (noise in logs, meaningless error-path handling, and a panel that only
  accidentally rendered empty).
- **Fix:** fetch is gated on `hasPermission("expert_requests:view_queue")`
  (derived as a primitive so it can be a stable effect dependency —
  `hasPermission` itself is a per-render closure and must never go in a dep
  array); the panel now renders a permission-aware state ("Shared triage
  queue restricted to domain specialists — escalations you raise appear in
  the case's Specialists tab") with the Triage Queue link hidden, plus real
  loading/empty states instead of a silent void.
- **Verification (executed):** dev-server log shows `GET / 200` dashboard
  loads with **zero** subsequent `/api/experts` requests for commercial
  sessions (previously 403 per load); login+customer e2e 8/8 green.
- **Status:** **FIXED** — commit `28f665c`.

---

## REM-OH-011 — F-SEC-02: admin page bundled seed credentials — P2

- **Issue:** `src/app/admin/page.tsx` was a client component importing
  `SEED_USERS` directly from `seed-data.ts`, which pulled the demo bcrypt
  hash (`DEMO_PASSWORD_HASH`) and every seeded identity into the browser
  bundle, and rendered a **static seed list** instead of the real accounts
  in the database (a screen that lied about what it showed).
- **Fix:** new `GET /api/admin/users` — server-enforced
  `admin:manage_users` (Super Admin / Platform Admin), returning only
  non-secret fields (`id, name, email, role, department, isActive`);
  password hashes never leave the server. The page now fetches it only when
  the session holds the permission (no guaranteed-403 fetch) and renders
  loading / denied / error / empty states.
- **Verification (executed):** live probes — commercial → **403**,
  anonymous → **401**, `admin.demo@example.test` → **200** with 7 accounts
  and no `passwordHash`/bcrypt material in the payload; ripgrep proves no
  `"use client"` file imports `seed-data`; no `$2[aby]$` hash and no
  `SEED_USERS`/`DEMO_PASSWORD_HASH` string in any `.next/static` chunk;
  tsc=0, lint=0, vitest 59/59, custom 26/26.
- **Status:** **FIXED** — commit `a1b1262`.

---

## REM-OH-012 — F-TEST-03: IDOR tests read the shared dev database — P2

- **Issue:** `src/core/security/api-guard.test.ts` never pinned
  `TELCO_PG_DATA_DIR`, so its store-consulting assertions
  (`canAccessCustomer` → `getCases`) read the **live** `.data/pglite` — the
  running dev server's store. The suite therefore passed on a fresh
  database (58/58) and turned red once E2E runs had raised NETWORK_SDWAN
  escalations on the seed customer's cases, which legitimately grant
  specialists customer access through the REM-OH-006 predicate. Two
  processes could also hold one PGlite directory.
- **Fix:** pin `TELCO_PG_DATA_DIR=""` (in-memory, virgin, auto-seeded per
  run) and load the storage layer via dynamic `await import()`, mirroring
  `persistence.test.ts`. Replaced the history-dependent assertion with a
  **deterministic store-backed fixture**: save a customer, save a case with
  an unassigned NETWORK_SDWAN request, then assert the positive (network
  specialist reaches the customer behind the case) and the negatives
  (commercial without ownership, specialist from a wrong domain). This is
  now the only coverage of `canAccessCustomer`'s store-consulting path —
  previously it was exercised solely by shared-state accident.
- **Verification (executed):** full suite **59/59 with no env pin** (worst
  case, live store present), api-guard alone 18→19 tests green, tsc=0,
  lint=0, custom 26/26.
- **Status:** **FIXED** — commit `84a7de2`.

---

## REM-OH-013 — F-DOC-01: stale README/architecture claims + compose mail gap — P2

- **Issue:** documentation drifted from the remediated reality: README still
  claimed an "in-memory repository" and "Postgres not yet wired" (both false
  since `8bf5b4c`), the ARCHITECTURE diagram advertised a "Redis Cache &
  Job Queue" and "Encrypted Object Storage" that do not exist, compose
  passed `STORAGE_PROVIDER`/`STORAGE_LOCAL_PATH` vars the app never reads,
  and — the functional half — **compose passed no SMTP vars at all** while
  its own comment promised "the app relays to this (SMTP_HOST=mailpit)",
  so production-mode notifications would fail mail validation on first use.
- **Fix:** README Option-C section, service table, tree comment and Known
  Limitations item 1 rewritten to the true state (SQL persistence, Postgres
  wired, Redis explicitly "reserved", Mailpit row added); ARCHITECTURE
  diagram relabelled (`PostgreSQL 16 (prod) / PGlite (dev)`, reserved Redis,
  metadata-only documents); compose app service now passes
  `SMTP_HOST/SMTP_PORT/SMTP_FROM` (defaults: bundled Mailpit) + `APP_URL`,
  with optional relay overrides documented in `docker-compose.env.example`;
  phantom `STORAGE_*` vars removed (uploads volume kept and labelled
  "reserved" — document storage is metadata-only today).
- **Verification:** static/config only — **no Docker CLI exists in this
  environment**, so `docker compose up` was not executed; the SMTP
  defaults match the unit-tested `resolveMailConfig` contract
  (`notifier.test.ts` asserts production requires `SMTP_HOST`+`SMTP_FROM`).
- **Status:** **FIXED (config-verified only; compose execution unverified)**.

---

## REM-OH-014 — Dev PGlite store corrupted by hard process kill — P1 (recovered)

- **Issue:** during the final build gate the dev server was stopped with
  `Stop-Process -Force` (a hard kill, no graceful shutdown) while PGlite
  held its data directory open. The store under `.data/pglite` was left
  with a stale `postmaster.pid` and an inconsistent WAL/data state:
  `PGlite.create(dataDir)` failed on **every** request with
  `RuntimeError: Aborted()`, so all DB-backed routes 500'd
  (`/api/dev/personas`, `/api/auth/login`, `/api/health/ready` → 503) and
  the E2E run collapsed (10 failed / 3 passed / 3 not run). Reproduced
  **independently** with a standalone `PGlite.create('.data/pglite')`
  script → same abort, proving the directory (not the server process)
  was the fault. This is an **operational incident**, not an application
  defect: the same kill pattern had also been used earlier, and a
  concurrent-vitest-before-F-TEST-03-fix (api-guard tests opening the
  shared directory) may have contributed to the initial inconsistency.
- **Recovery (executed):**
  1. killed the dev process tree and confirmed port 3000 free;
  2. **preserved** the damaged store as `.data/pglite.corrupt-20261103`
     (kept for forensics; safe to delete once no longer needed);
  3. removed the stale `postmaster.pid` first (no-op — data itself was
     inconsistent), then started a fresh dev server with **no**
     `.data/pglite` → the connection layer recreated the directory,
     applied migrations (`1 applied` in `/api/health/ready`) and
     auto-reseeded the 7 demo personas;
  4. verified recovery live: personas **200**, ready **200** (db +
     migrations ok), commercial login **200**, admin directory **7
     accounts**, Mailpit **200**;
  5. re-ran the full E2E suite: **16/16**, then **16/16 again**
     (consecutive run — stability confirmed; the first post-recovery run
     was 14/16 with both failures in `case.spec.ts` on the cold dev
     server, and `case.spec.ts` passed 3/3 in isolation immediately
     after).
- **Contributing fixes already in place (no code change needed):**
  F-TEST-03 (`84a7de2`) already removed the other opener of the shared
  directory (tests now pin `TELCO_PG_DATA_DIR=""`), so a test run can no
  longer hold the dev store's directory — the remaining trigger is
  force-killing the dev server mid-write.
- **Residual / prevention:** **do not `Stop-Process -Force` the dev
  server** — terminate it gracefully (Ctrl+C / closing the shell) so
  PGlite can checkpoint and close cleanly. If the store aborts again,
  the recovery procedure above is the documented fix. A production
  PostgreSQL backend (required in production by design) is immune to
  this WASM/SQLite-style single-directory hazard. Note also the benign
  dev-log warning `Should not import the named export 'version'` from
  `api/health/liveness/route.ts` (package.json default-export shape) —
  cosmetic, does not affect the 200 response.
- **Status:** **RECOVERED** — root cause environmental (hard kill),
  recovery executed and verified, E2E restored to 16/16 ×2.

---

## REM-OH-015 — Founding (bootstrap) administrator + account provisioning (G-01) — P1

- **Issue:** every store's only administrators were `@example.test` demo
  fixtures — there was no real, non-demo account to own the workspace, and no
  way to create accounts (G-01: `POST/PATCH /api/admin/users` missing).
  Provisioning a real user today meant editing the database by hand.
- **Root design:** `resolveBootstrapCredentials(env, userCount)` (pure,
  unit-tested) defines the policy:
  - **production, empty store, missing `BOOTSTRAP_ADMIN_EMAIL`/
    `BOOTSTRAP_ADMIN_PASSWORD`** → throws `SECURITY FAULT` (fail-loud: a
    deployment nobody can sign in to must not boot silently);
  - **production, any account exists** → bootstrap never runs again (null);
  - **development/test** → `admin@telcoqualify.local` / `TelecomDemo2026!`
    defaults (both env-overridable).
  `ensureBootstrapAdmin()` runs **before** demo seeding inside
  `ensureSeeded()`, so on a fresh store the administrator is literally the
  **first row** of `users` (proved by `ORDER BY ctid` in
  `bootstrap-admin.test.ts`); the seeding flag is only set on success.
  Demo seeding is now gated **per table** (users gate counts only
  `@example.test` rows), so the bootstrap admin never suppresses the 7
  personas and re-runs stay idempotent.
- **Account management (G-01):**
  - `POST /api/admin/users` — zod validation, bcrypt cost 10, password ≥12
    chars, 409 on duplicate email, audit `ADMIN_USER_CREATED`, safe-user
    response (no hash), behind `admin:manage_users`.
  - `PATCH /api/admin/users/[id]` — role / isActive / profile / password,
    audit `ADMIN_USER_UPDATED`, with **self-lockout guards** (cannot
    deactivate self, cannot change own role → 400) and a **last-manager
    guard** (any update that would leave zero active `admin:manage_users`
    holders → 409).
  - `/admin` UI: properly-labelled provisioning form (`htmlFor`/`id`),
    per-row role-select + activate/deactivate, own row shows no controls
    (the API would reject them anyway), success/error banners.
  - `/api/dev/personas` now filters to `@example.test` — the founding admin
    must never leak into the demo quick-login panel or any client bundle.
- **Store reset (user-approved):** old store preserved as
  `.data/pglite.pre-admin-20261104` (plus the earlier forensic copy
  `.data/pglite.corrupt-20261103`); fresh start auto-bootstrapped the admin
  **then** the 7 personas — server log proves the order:
  `Bootstrap administrator created: admin@telcoqualify.local` followed by
  `seeding development personas`. Live verification: admin login 200,
  wrong password 401, directory **8 accounts** (exactly 1 `USR-ADMIN-001`),
  personas **7** with no admin leak, demo logins 200.
- **Tests:** `src/core/storage/bootstrap-admin.test.ts` (**11**: 6 pure
  policy incl. both fail-loud branches, 5 store: first-by-ctid, uniqueness,
  bcrypt verify + negative, audit row, idempotency) and
  `e2e/admin.spec.ts` (**3**: UI provisioning → account appears in directory;
  provisioned account signs in with its temp password and gets 403 on
  directory + create; self-lockout UI hiding + API 400×2 + persona leak
  check). `persistence.test.ts` persona assertion scoped to `@example.test`
  fixtures (the bootstrap admin is intentionally not a fixture).
- **Status:** **FIXED** — gates: tsc 0, lint 0, vitest **76/76**,
  custom **26/26**, E2E **19/19 ×2 consecutive**, build exit 0,
  client-bundle secret scan clean (no demo password / bcrypt hash /
  bootstrap email / seed import in `.next/static`).

---

## Verified gate state (as of REM-OH-015 — final)

| Gate | Result |
|---|---|
| `tsc --noEmit` | 0 errors |
| `eslint --max-warnings=0` | 0 warnings |
| Vitest | **76/76** (9 files: persistence, notifier, IDOR incl. store-backed fixture, RBAC, state machine, qualification, completeness, jwt security contract, **bootstrap admin**) |
| Custom business-rule harness | 26/26 |
| Playwright E2E | **19/19 — twice consecutively** (login, customer, case, expert flow, email, **admin RBAC provisioning**); previously 16/16 ×2 post store recovery |
| `next build` | exit 0 (clean `.next`, ports free); production `.next/static` secret scan clean (no demo password / bcrypt hash / bootstrap email / seed import) |
| Live login | 200 (browser + API, demo + **founding admin**); wrong password 401; rate-limit probe `401×5 → 429`, legit login 200 after |
| Live restart persistence | probe survived |
| Live local email | messages in Mailpit (manual + E2E) |
| Expert confidentiality | internal notes hidden from commercial (UI + API) |
| Security headers | CSP present on live responses; HSTS production-only (as designed) |
| Health probes | `/api/health/ready` 200 (db+migrations), liveness version from package.json |
| dev-guard | refuses `dev`/`build` while ports busy (both refusals executed) |
| Admin directory RBAC | live: commercial 403 / anon 401 / admin 200, zero hash material in payload |
| Client-bundle secret scan | no bcrypt hash / seed constants / demo password / bootstrap email in `.next/static`; no client `seed-data` import |
| Case completeness | live render `25% · 2/8 sections`; save round-trip stores computed value (0 → 25) |
| JWT security contract | `jwt.test.ts` executes prod fail-loud (missing/short secret → throw), tamper rejection, cookie flags |
| Store recovery (REM-OH-014) | corrupt dir preserved, fresh store auto-reseeded, E2E restored 16/16 ×2 |
| Bootstrap admin (REM-OH-015) | fresh store: admin row FIRST (log + ctid test), directory 8 accounts / personas 7 (no leak), prod fail-loud policy unit-tested, self-lockout + last-manager guards live (E2E 400/403 proven), store reset with backup `.data/pglite.pre-admin-20261104` |
