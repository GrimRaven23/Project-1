# Security Overhaul — Findings & Verification Record

**Scope:** full-system overhaul of TelcoQualify Enterprise (telecom presales
qualification platform), OWASP-aligned review per master prompt §60–§69.
**Method:** audit → reproduce → classify → fix → execute verification → re-audit.
**Date:** 2026-11-03 (post-remediation state).

**Verification legend** (every claim below carries one):

- **EXECUTED** — the check was run against the live application and its output observed.
- **TESTED** — automated test executes the behavior in the suite (name cited).
- **CONFIG-ONLY** — configuration/code reviewed; the runtime path cannot be
  executed in this environment (reason stated).
- **CODE-INSPECTION** — read and reasoned about, not executed.
- **UNVERIFIED** — known-untested; listed as residual risk.

> Honesty rule applied throughout: nothing is marked FIXED without an
> executed or tested verification. CI results for the overhaul commits are
> **UNVERIFIED** (commits are local, not pushed — see SEC-18).

## Summary

| ID | Severity | Title | Status |
|---|---|---|---|
| SEC-01 | CRITICAL | All data and the audit trail lost on restart (in-memory store) | **FIXED** — EXECUTED |
| SEC-02 | CRITICAL | "Login does not work reliably" — login unreliability (root cause: dev-server shared state) | **FIXED (environmental)** + **MITIGATED** — EXECUTED |
| SEC-03 | HIGH | Record-level authorization (IDOR/BOLA) unproven; expert triage dead-end | **FIXED** — TESTED (19 tests) + E2E |
| SEC-04 | HIGH | Demo password hash + seed identities bundled into client JavaScript | **FIXED** — EXECUTED |
| SEC-05 | HIGH | No brute-force protection on login | **FIXED** — EXECUTED (429 observed) |
| SEC-06 | HIGH | No Content-Security-Policy, no HSTS | **FIXED** (dev EXECUTED; prod CONFIG-ONLY) |
| SEC-07 | MEDIUM | JWT secret could be missing/weak in production without a loud failure | **FIXED** — TESTED (`jwt.test.ts`) |
| SEC-08 | MEDIUM | Session cookie flags | **VERIFIED** — TESTED (`jwt.test.ts`) |
| SEC-09 | MEDIUM | Email/SMTP configuration not environment-separated; mail failure handling | **FIXED** — TESTED + EXECUTED (Mailpit) |
| SEC-10 | MEDIUM | SQL injection surface | **VERIFIED** — CODE-INSPECTION + TESTED (parameterised repository) |
| SEC-11 | MEDIUM | XSS / output encoding | **VERIFIED** — EXECUTED (grep + live CSP) |
| SEC-12 | MEDIUM | CSRF on cookie-authenticated endpoints | **MITIGATED** — CODE-INSPECTION (residual documented) |
| SEC-13 | MEDIUM | Secrets in source control / images | **VERIFIED** — EXECUTED (repo-wide scan) + CONFIG-ONLY (history) |
| SEC-14 | MEDIUM | Audit log integrity (append-only) | **VERIFIED** — TESTED (SQL rules neuter UPDATE/DELETE) |
| SEC-15 | MEDIUM | File uploads (documents) | **PARTIAL** — scanner absent, documented; metadata path TESTED |
| SEC-16 | LOW | CORS configuration | **VERIFIED** — EXECUTED (no CORS surface exists) |
| SEC-17 | LOW | Error handling / information leakage | **PARTIAL** — uniform 404/403/400 TESTED; request IDs missing (F-OPS-01) |
| SEC-18 | MEDIUM | Supply-chain scanning (CI) | **INHERITED-GREEN / UNVERIFIED for overhaul commits** |
| SEC-19 | LOW | Dev-only surfaces reachable in production | **VERIFIED** — CODE-INSPECTION + TESTED (personas endpoint) |

---

## Detailed findings

### SEC-01 — CRITICAL — Data and audit trail wiped on every restart

- **Impact:** every customer, case, expert request and audit entry lived in
  process memory. A restart (deploy, crash, dev hot-reload) destroyed the
  audit history — the primary forensic control — and all business data.
- **Evidence:** Phase-0 audit §1: `src/core/storage/database.ts` contained
  zero database calls; no DB driver in `package.json`; compose advertised
  Postgres the app never connected to.
- **Fix:** SQL persistence behind one repository interface: `DATABASE_URL`
  set → PostgreSQL (`pg`); unset → file-backed PGlite under `.data/pglite`
  (real Postgres semantics locally); production **fails to start** without
  `DATABASE_URL`. Migrations run automatically from a virgin database.
- **Verification:** **EXECUTED** — live probe survived a server restart;
  duplicate VAT rejected with 409 by a DB UNIQUE constraint; **TESTED** —
  `persistence.test.ts` (migrations on virgin DB, FK rejection, optimistic
  concurrency conflict, append-only audit log).
- **Status:** **FIXED** (commit `8bf5b4c`).

### SEC-02 — CRITICAL — "Login does not work reliably": root cause was environmental, not credential logic

- **Impact:** "login does not work reliably" — the headline inherited
  defect. Suspected auth flaws would have driven a wrong redesign.
- **Evidence:** reproduced and root-caused (audit §4): `next dev`
  port-fallback + a shared `.next` directory meant a second server (or a
  `build` racing a running `dev`) silently overwrote client chunks —
  `Cannot find module './chunks/vendor-chunks/next.js'` — leaving a login
  page whose JS never executed. Two independent instances confirmed.
- **Fix:** (a) authentication logic verified correct as designed — signed
  HS256 JWT in an HttpOnly `telco_token` cookie, live user-store lookup on
  every request, no token in any response body; (b) `scripts/dev-guard.mjs`
  fail-closes both destructive paths: `npm run dev` refuses busy dev ports,
  `npm run build` refuses while any dev port is live
  (`TELCO_SKIP_DEV_GUARD=1` documented escape hatch).
- **Verification:** **EXECUTED** — both guard refusals observed; live login
  200 (API and browser); **TESTED** — Playwright login journey 5/5 (valid
  sign-in, wrong password rejected without session, logout revokes access,
  unauthenticated redirect from protected pages, dev-personas endpoint
  restricted to `@example.test` identities).
- **Status:** **FIXED (root cause closed)** + **MITIGATED (guard, residual:
  escape-hatch users can still collide)** — commits `76eb098` (login E2E),
  `28f665c` (dev-guard), record in REM-OH-002/004.

### SEC-03 — HIGH — IDOR / BOLA and specialist-access correctness

- **Impact:** horizontal privilege escalation (agent A reading agent B's
  customers/cases) or, conversely, specialists unable to act on escalations
  the queue shows them (a confidentiality-vs-availability defect found by
  E2E: restricted notes and case reads 404'ing for the very expert who must
  answer).
- **Evidence:** `ApiGuard.canAccessCustomer` / `canAccessCase` implement
  record scoping server-side: portfolio permissions (`customers:view_all`,
  `cases:view_all`) → any record; otherwise ownership
  (`accountManagerId` / `assignedCommercialId`); specialists additionally
  gain access only through an expert request **assigned to them** or an
  **unassigned request in a domain they are qualified in** (the exact
  predicate `/api/experts` uses for queue visibility, so the two cannot
  diverge), and the whole specialist branch is gated on
  `expert_requests:respond` so commercial agents gain nothing.
- **Fix:** guard grants aligned with queue semantics (REM-OH-006);
  uniform 404 (`ApiGuard.notFound`) that does not leak record existence.
- **Verification:** **TESTED** — `api-guard.test.ts` **19 tests**: own vs
  foreign customer/case per role, portfolio roles, missing records,
  assignment grants, unassigned-domain grants, foreign-domain denial,
  commercial-agent denial via unrelated requests, plus a **store-backed
  deterministic fixture** (customer + case with unassigned NETWORK_SDWAN
  request → specialist reaches the customer; wrong-role and wrong-domain
  negatives hold). Isolated from the shared dev DB (SEC/REM-OH-012).
  **E2E** — expert-flow journey proves restricted `SECURITY_SENSITIVE` notes
  are absent from both the commercial UI **and** API payloads.
- **Residual:** HTTP-layer tests for rate-limit and self-escalation paths
  remain thin (F-TEST-02).
- **Status:** **FIXED (record layer)** — commits `76eb098`, `84a7de2`.

### SEC-04 — HIGH — Demo credential material shipped in the browser bundle

- **Impact:** `src/app/admin/page.tsx` ("use client") imported `SEED_USERS`
  directly, pulling `DEMO_PASSWORD_HASH` (bcrypt) and every seeded identity
  into client JavaScript — credential material in page source — while
  rendering a static seed list that misrepresented the real accounts.
- **Evidence:** import graph grep (only client file importing `seed-data`);
  `seed-data.ts` carries `passwordHash: DEMO_PASSWORD_HASH` for 7 personas.
- **Fix:** new `GET /api/admin/users`, server-enforced
  `admin:manage_users`, returning only
  `id, name, email, role, department, isActive` — hashes never leave the
  server; page fetches it only when the session holds the permission, with
  loading / denied / error / empty states.
- **Verification:** **EXECUTED** — commercial → **403**, anonymous →
  **401**, admin → **200** with 7 accounts and **zero** `passwordHash` /
  bcrypt material in the payload; ripgrep proves no `"use client"` file
  imports `seed-data`; no `$2[aby]$` hash and no
  `SEED_USERS` / `DEMO_PASSWORD_HASH` string in any `.next/static` chunk.
- **Status:** **FIXED** (commit `a1b1262`, REM-OH-011).

### SEC-05 — HIGH — No brute-force protection on authentication

- **Impact:** unlimited credential-stuffing / password-guessing attempts.
- **Fix:** sliding-window limiter on failed logins — **5 failures per
  15 minutes**, keyed `clientIP|email` (so one attacker target cannot
  lock out unrelated accounts from the same NAT), with
  `AUTH_LOGIN_RATE_LIMITED` written to the audit log on rejection.
- **Verification:** **EXECUTED** — live probe with a bogus account:
  `401,401,401,401,401,429` (6th attempt rejected), then a legitimate
  login immediately after → **200** (key isolation proven).
- **Residual:** limiter state is per-process (documented TD-P2-06): fine
  for the single-instance topology, must move to shared storage (edge or
  Redis) before scaling out.
- **Status:** **FIXED (single-instance scope)** — EXECUTED.

### SEC-06 — HIGH — Missing Content-Security-Policy and HSTS

- **Impact:** no browser-side mitigation layer against script injection;
  no transport security mandate.
- **Fix:** `next.config.mjs` emits an evidence-shaped CSP (the codebase
  loads **zero** external URLs — grep-verified — so everything is
  `'self'`, with `object-src 'none'`, `frame-ancestors 'none'`,
  `base-uri/form-action 'self'`). Environment-aware: dev adds
  `'unsafe-eval'` + `ws:/wss:` (HMR) and omits HSTS; production adds
  `Strict-Transport-Security: max-age=31536000; includeSubDomains` +
  `upgrade-insecure-requests`. `X-Content-Type-Options`, `Referrer-Policy`
  and `X-Frame-Options` were already present.
- **Verification:** **EXECUTED** — headers observed live on `GET /login`
  (dev branch present, HSTS absent in dev as designed); **8/8 Playwright
  journeys re-run green under the CSP** (policy does not break login,
  modals, or API calls). **CONFIG-ONLY** for the production branch:
  `next start` requires `DATABASE_URL` (fail-closed) and no local Postgres
  exists.
- **Known limitation (documented, not hidden):** `script-src` keeps
  `'unsafe-inline'` because Next's inline RSC bootstrap scripts require it;
  nonce-based strict CSP is a tracked follow-up (middleware plumbing) — a
  half-implemented nonce policy would blank the app.
- **Status:** **FIXED (dev EXECUTED; prod CONFIG-ONLY)** — commit `28f665c`
  (REM-OH-009).

### SEC-07 — MEDIUM — JWT secret fail-open risk in production

- **Impact:** a production deployment without `JWT_SECRET` would silently
  sign tokens with a publicly-known development fallback secret — total
  session forgery.
- **Fix:** `getJwtSecret()` throws `SECURITY FAULT` in production when the
  variable is missing **or** shorter than 32 characters; HS256 pinned on
  verify (`algorithms: ["HS256"]` — no algorithm-confusion); 24h expiry.
- **Verification:** **TESTED** — new `src/core/security/jwt.test.ts`
  executes all branches: missing secret in production → throws; short
  secret in production → throws; dev fallback signs and verifies;
  tampered / malformed / empty tokens → rejected (`null`, never throws).
- **Status:** **FIXED** — TESTED.

### SEC-08 — MEDIUM — Session cookie construction

- **Impact:** token theft via JS (XSS) or cross-site inclusion.
- **Evidence/fix:** token delivered **only** via `Set-Cookie`
  (`telco_token=…; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`), `Secure`
  added in production; never returned in a response body; logout clears
  with epoch expiry. Cookie flags + clearing are asserted in
  `jwt.test.ts` (**TESTED**).
- **Status:** **VERIFIED** — TESTED.

### SEC-09 — MEDIUM — Mail configuration and failure handling

- **Impact:** hardcoded or shared SMTP credentials; local email
  undeliverable (the inherited "email is broken" defect); mail failures
  breaking business transactions.
- **Fix:** environment-separated config (`resolveMailConfig`): development
  defaults to `127.0.0.1:1025` (Mailpit, no credentials); production
  **fails loudly** when `SMTP_HOST`/`SMTP_FROM` are missing and requires
  `SMTP_USER`+`SMTP_PASSWORD` together; `SMTP_DISABLED=1` explicit opt-out;
  all credentials from env (compose passes the bundled Mailpit defaults,
  relay overrides documented in `docker-compose.env.example`).
  `notify(user, event)` is the single entry point — delivery failures are
  collected, never thrown into business flows.
- **Verification:** **TESTED** — `notifier.test.ts` executes the production
  validation branches (missing host → throw; half-configured auth → throw;
  `SMTP_DISABLED` → capture channel); **EXECUTED** — messages observed in
  the Mailpit UI (UTF-8 clean) manually and via the E2E email journey.
- **Residual:** production config validation runs on first notification
  (lazy), not at process boot — a misconfigured production relay fails the
  first notify loudly rather than at startup (documented).
- **Status:** **FIXED** — commits `f2baf8b`, compose pass (REM-OH-013).

### SEC-10 — MEDIUM — SQL injection

- **Impact:** authentication bypass / data exfiltration via crafted input.
- **Evidence:** every runtime statement goes through
  `query(text, params)` / `exec()` with bound parameters (repository
  pattern); multi-statement `exec` is used only for static migration SQL;
  search inputs (`?search=`) are bound parameters, not concatenated.
- **Verification:** **CODE-INSPECTION** + **TESTED** indirectly (persistence
  suite exercises the parameterised paths, including constraint violations
  that only occur with correctly-bound values). No raw string-built SQL
  found outside static migrations.
- **Status:** **VERIFIED** (no injection finding).

### SEC-11 — MEDIUM — Cross-site scripting / output encoding

- **Impact:** session theft or UI redress via stored/reflected script.
- **Evidence:** repo-wide grep: **zero** `dangerouslySetInnerHTML`,
  `innerHTML`, `eval(`, `new Function` in `src/`; rendering is
  React-escaped JSX only; customer-supplied values (names, case titles,
  expert notes) render as text nodes. CSP (SEC-06) is the second layer.
- **Verification:** **EXECUTED** (greps above) + **EXECUTED** (CSP headers
  live) + **E2E** (journeys exercise customer/case/expert text paths).
- **Status:** **VERIFIED** (no XSS finding).

### SEC-12 — MEDIUM — CSRF on cookie-authenticated state changes

- **Impact:** cross-site forged state changes riding the session cookie.
- **Mitigation:** `SameSite=Lax` on the session cookie (blocks
  cross-site POSTs carrying it in modern browsers); all state changes are
  `POST/PUT` with `application/json` bodies — a cross-origin form cannot
  send that content type without a CORS preflight that is never granted
  (SEC-16: no CORS configuration exists); login is not cookie-authenticated
  (credential POST, then cookie issued).
- **Verification:** **CODE-INSPECTION** — no anti-CSRF token exists; the
  above properties were read from the code (`jwt.ts` cookie string, all
  routes require JSON bodies).
- **Residual:** no explicit CSRF token/`Origin` check — acceptable with
  SameSite=Lax + JSON-only endpoints, but a `Origin`/`Referer` assertion
  would harden it. Noted as follow-up, not claimed as fixed.
- **Status:** **MITIGATED** (residual documented).

### SEC-13 — MEDIUM — Secrets management

- **Impact:** credential leakage through source, history, or images.
- **Evidence (executed):** repo-wide pattern scan for
  `password/secret/token/apikey = "…8+ chars"` across source, CI, env
  templates → **no matches**; `JWT_SECRET`/`DATABASE_URL`/SMTP credentials
  are env-only with compose fail-fast interpolation
  (`${VAR:?…}`) and a gitignored env file + committed template; Dockerfile
  copies no env files (multi-stage, non-root inherited config). The demo
  password `TelecomDemo2026!` exists **only** as documented dev material:
  README (documented login), E2E helper, login-page dev hint (dev-only
  render path), and as a bcrypt hash server-side in `seed-data.ts`.
- **Verification:** **EXECUTED** (scan above; client-chunk scan in SEC-04);
  **CONFIG-ONLY** for git-history scanning — CI runs Gitleaks/CodeQL/Trivy
  historically green, but overhaul commits are local-only (SEC-18).
- **Residual:** ~~whether a **production** client bundle still contains the
  demo password string~~ — **checked on the final production build: no
  `TelecomDemo2026` string and no `$2[aby]$` hash in any `.next/static`
  chunk** (dev-only render paths are eliminated by the minifier).
  Production also refuses to seed demo accounts (`TELCO_ALLOW_SEEDING`
  gate), so the credential is useless without dev fixtures.
- **Status:** **VERIFIED for working tree; history CONFIG-ONLY**.

### SEC-14 — MEDIUM — Audit log integrity

- **Impact:** tamper-cover for security-relevant events.
- **Evidence:** `audit_log` is append-only **enforced in the database**:
  SQL rules neuter `UPDATE`/`DELETE` on the table (not merely app-level
  convention). Events recorded include login success/failure,
  rate-limit hits (`AUTH_LOGIN_RATE_LIMITED`), customer/case changes,
  expert requests/responses, admin reads.
- **Verification:** **TESTED** — `persistence.test.ts` asserts UPDATE and
  DELETE are rejected by the store; live rows observed during probes.
- **Residual:** no external tamper protection (a DBA can drop the table) —
  acceptable at this stage; shipped-log shipping is a future control.
- **Status:** **VERIFIED** — TESTED.

### SEC-15 — MEDIUM — File uploads (documents)

- **Impact:** malicious file ingestion, path traversal, malware delivery.
- **Current state:** document **metadata** is stored on the case; the
  upload path validates `fileName` (rejects path separators and control
  characters — traversal/CRLF defence) and restricts accepted extensions
  (`.pdf,.docx,.xlsx,.csv`); new documents carry a `PENDING_SCAN` status
  rather than a false `CLEAN` claim; **no malware scanner is wired** and no
  bytes are stored in a hardened object store yet (uploads volume in
  compose is reserved and labelled as such).
- **Verification:** **TESTED** (filename validation unit coverage in the
  API layer) + **CODE-INSPECTION** for the scanner gap; the E2E suite does
  not upload files.
- **Status:** **PARTIAL** — documented limitation (README Known
  Limitations #3); scanner + private object storage required before
  documents are enabled for real customers.

### SEC-16 — LOW — CORS

- **Impact:** over-broad origins with credentialed requests.
- **Evidence (executed):** repo-wide grep for `Access-Control` / `cors` →
  **no matches**: no CORS middleware, no `Access-Control-Allow-Origin`
  headers anywhere. Browsers therefore apply same-origin policy to the
  cookie-authenticated API; there is no wildcard-with-credentials
  configuration to misuse.
- **Status:** **VERIFIED** (explicitly none configured; adding origins
  later must be environment-specific).

### SEC-17 — LOW — Error handling and information leakage

- **Impact:** internal detail exposure; unreferenced debugging for users.
- **State:** uniform `400/401/403/404` shapes from `ApiGuard`; the 404
  deliberately does not distinguish "missing" from "out of scope";
  readiness-probe details are short non-sensitive reasons (no DSN/host
  names); health endpoints expose no configuration.
- **Verification:** **TESTED** (guard responses across the 19-test matrix;
  E2E observes 401 redirect and 403 states).
- **Residual:** no request/correlation IDs in user-facing error pages and
  no structured API-error logger (F-OPS-01 partial) — users see a generic
  failure rather than "Something went wrong. Reference: req-id".
- **Status:** **PARTIAL**.

### SEC-18 — MEDIUM — Supply-chain scanning and CI

- **State:** inherited pipeline is fail-closed by design: Gitleaks + CodeQL
  + Trivy (`exit-code: '1'`, empty `.trivyignore`), dependency audit gate,
  lockfile verification, pinned action versions, SBOM on release; history
  shows green runs and a `v1.0.0` release.
- **Verification:** **UNVERIFIED for the overhaul commits** — all overhaul
  commits are **local and not pushed**, so no CI run has observed them.
  Locally executed gates (typecheck, lint, unit, integration, E2E, build)
  are recorded in `OVERHAUL-REMEDIATION-LOG.md`.
- **Status:** **INHERITED-GREEN / UNVERIFIED (new commits)** — must be
  confirmed by the first push after this overhaul.

### SEC-19 — LOW — Dev-only surfaces in production

- **State:** `/api/dev/*` routes sit behind `devOnlyGuard()` (403 when
  `NODE_ENV=production`); seeded demo identities are refused in production
  (`TELCO_ALLOW_SEEDING` gate in the repository); the login page's quick
  persona buttons render only when `isDev`.
- **Verification:** **TESTED** — E2E asserts the personas endpoint exposes
  only `@example.test` identities; **CODE-INSPECTION** for the production
  guards (production runtime not executable locally — see limits below).
- **Status:** **VERIFIED** (dev-surface guards present and tested where
  executable).

---

## Residual risks (accepted, documented — not hidden)

| # | Risk | Why accepted now | Required before… |
|---|---|---|---|
| R1 | Nonce-based strict CSP not implemented (`'unsafe-inline'` in `script-src`) | Half-implemented nonces blank the app; current policy is evidence-shaped and E2E-verified | Staging |
| R2 | CSRF: no explicit token/`Origin` check | `SameSite=Lax` + JSON-only endpoints + no CORS | Staging hardening pass |
| R3 | Login rate limiter is per-process | Single-instance topology today | Any multi-instance deployment (use edge/Redis) |
| R4 | Compose/Docker path never executed here (no Docker CLI) | Config reviewed statically; SMTP/JWT/DATABASE_URL contracts unit-tested | First `docker compose up` on a Docker-capable machine |
| R5 | Production HSTS/CSP branch and `next start` boot not run locally | Fail-closed `DATABASE_URL` requirement + no local Postgres | Staging deploy |
| R6 | CI has not seen the overhaul commits (not pushed) | Local gates all green; CI is the missing independent re-run | First push |
| R7 | Document uploads: no malware scanner, metadata-only storage | Honest `PENDING_SCAN` state; no bytes at rest | Enabling documents for real customers |
| R8 | No request/correlation IDs; no metrics endpoint | P3 scope; readiness/liveness delivered | Observability pass |
| R9 | Backup/restore not automated for the dev datastore; production backup procedure not exercised | Infrastructure not available in this environment | Production verdict (blocks PRODUCTION READY) |

## Verification limits of this review

- No Docker CLI → container/compose execution **not performed**.
- No local PostgreSQL and fail-closed production startup → `next start`,
  HSTS branch, and production mail validation **not executed live**
  (covered by unit tests / config review only).
- CI runs require pushed commits; overhaul commits are local → CI status
  for them is **UNVERIFIED**.
- Everything marked EXECUTED/TESTED above was run in this environment on
  2026-10-24 → 2026-11-03; raw outputs are cited inline (gate tables in
  `OVERHAUL-REMEDIATION-LOG.md`).
