# TelcoQualify Enterprise — Full-System Overhaul Final Report

**Date:** 2026-11-03
**Scope:** complete audit → repair → verify cycle over the inherited Next.js
telecom presales platform, per the 140-requirement master prompt.
**Business scope preserved throughout:** customer needs + current environment +
products + rules + expert input → explainable proposed solution. The platform
was **not** turned into a CRM/ERP/ticketing/helpdesk/AI assistant, and no
specialist decision was automated away.

**Readiness verdict: INTERNAL TEST READY.**
(Definition and the exact blockers preventing the next tier are in §9.)

---

## 1. Initial state (what was inherited)

| Area | Inherited reality |
|---|---|
| Persistence | **None.** All data in process memory (`database.ts` had zero DB calls), wiped on every restart; no DB driver in dependencies. |
| Email | **None.** No mail subsystem, no notification abstraction — the reported "email is broken" was actually "email does not exist". |
| Login | Reported as unreliable. Auth code itself was sound (HS256 JWT in HttpOnly cookie) but the app could silently break underneath it (§3). |
| Testing | Zero E2E. Unit coverage existed but one security suite read the shared dev database. |
| Security | No CSP, no HSTS, no login rate limit, no JWT fail-loud policy, seed credentials bundled into the admin page's client JS. |
| Ops | No readiness/liveness probes; compose advertised Postgres + Redis the app never connected to. |
| Docs | README claimed an "in-memory repository" and "Postgres not yet wired" — true when written, stale after the fixes. |
| Workflow | Expert triage queue was a **dead end**: specialists saw unassigned requests but every case read 404'd. |

Findings register with per-finding re-audit status: `FULL-OVERHAUL-AUDIT.md` §6.

## 2. Method executed

Discover → Audit → Reproduce → Classify → Design → Implement → Test →
Harden → Document → **Re-audit**. Every claim in this report carries an
executed verification (live probe, automated test, or build output); claims
that could not be executed in this environment are labelled **UNVERIFIED**
or **CONFIG-ONLY** and listed in §9 — nothing is asserted as "secure",
"CI-green", or "production ready" without evidence.

## 3. Root causes of the headline defects

### 3.1 "Login does not work" — environmental, not credential logic (REM-OH-002)

Reproduced and root-caused: `next dev` port-fallback + a shared `.next`
directory meant a second server (or a `build` racing a running `dev`)
silently overwrote client chunks —
`Cannot find module './chunks/vendor-chunks/next.js'` — leaving a login page
whose JavaScript never executed. Two independent instances confirmed.
**Fix:** auth verified correct as designed + `scripts/dev-guard.mjs`
fail-closes both destructive paths (`dev` refuses busy ports, `build`
refuses while a dev port is live; escape hatch documented).
**Verified:** both refusals executed; live login 200; Playwright login
journey 5/5.

### 3.2 "Email is broken" — there was no email at all (REM-OH-003)

**Fix:** `notify(recipient, event)` single entry point + nodemailer channel
(Mailpit in dev, approved relay in prod), lazy production SMTP validation
(`SMTP_HOST`/`SMTP_FROM` required, `SMTP_USER`+`SMTP_PASSWORD` together),
`SMTP_DISABLED=1` opt-out, failures collected never thrown into business
flows. **Verified:** messages observed in Mailpit (UTF-8 clean) manually and
via E2E; `notifier.test.ts` executes the production validation branches.

### 3.3 Expert triage dead-end — found by the new E2E suite (REM-OH-006)

Specialists saw unassigned OPEN requests in `/api/experts`, but
`canAccessCase` required an existing assignment → every read/respond 404'd.
**Fix:** access granted on the *same predicate* the queue uses (unassigned
request in a qualified domain, gated on `expert_requests:respond`), so queue
visibility and case accessibility cannot diverge. **Verified:** E2E expert
flow green; 19-test IDOR matrix.

### 3.4 Dev-store corruption — operational incident, recovered (REM-OH-014)

A `Stop-Process -Force` kill while PGlite held `.data/pglite` left a stale
`postmaster.pid` and inconsistent WAL state; every DB route aborted
(`RuntimeError: Aborted()`), reproduced standalone. **Recovery executed:**
corrupt dir preserved as `.data/pglite.corrupt-20261103`, fresh dev start
auto-migrated + reseeded 7 personas (live-verified 200s), E2E restored to
**16/16 twice consecutively**. Contributing factor (tests opening the shared
dir) was already removed by F-TEST-03. Residual: never force-kill the dev
server; production PostgreSQL is immune by design.

### 3.5 Founding administrator + account provisioning (REM-OH-015, closes G-01)

Every store now provisions a **real, non-demo founding administrator** as the
**first row of `users`** — before any demo fixture — which owns account
creation and RBAC assignment. Policy is the pure, unit-tested
`resolveBootstrapCredentials()`: production on an empty store **fails loud**
(`SECURITY FAULT`) unless `BOOTSTRAP_ADMIN_EMAIL`/`BOOTSTRAP_ADMIN_PASSWORD`
are both set, and never re-runs once any account exists; development uses
`admin@telcoqualify.local` (env-overridable). **New APIs:**
`POST /api/admin/users` (zod + bcrypt cost 10 + ≥12 chars, 409 duplicate,
audit `ADMIN_USER_CREATED`) and `PATCH /api/admin/users/[id]` (role/state/
profile/password, audit `ADMIN_USER_UPDATED`) behind `admin:manage_users`,
enforcing **self-lockout guards** (400: cannot deactivate self / change own
role) and a **last-manager guard** (409: never leave zero
`admin:manage_users` holders). `/admin` gained a labelled provisioning form
and per-row role-select + activate/deactivate (own row excluded);
`/api/dev/personas` now filters to `@example.test` so the real admin never
leaks into the demo panel or the client bundle. **Verified:** 11 new
bootstrap tests (first-by-ctid, bcrypt verify, audit row, idempotency, both
fail-loud branches) + 3 new E2E journeys (19/19 ×2); dev store reset with
backup `.data/pglite.pre-admin-20261104` — live directory 8 accounts,
personas 7, logins 200/401 correct.

## 4. What was built / changed

### Persistence & data (P0)
- SQL persistence behind one repository: `DATABASE_URL` → PostgreSQL (`pg`);
  unset → file-backed PGlite under `.data/pglite` (real Postgres semantics
  locally, survives restarts). **Production refuses to start without
  `DATABASE_URL`** (fail-closed).
- Auto-migrations from a virgin database; business invariants in the
  **database** (UNIQUE/FK/CHECK); optimistic concurrency rejects stale
  writers; audit log append-only **enforced by SQL rules**.

### Email (P1) · Workflow (P1) · E2E (P1)
- Mail subsystem as in §3.2; expert queue predicate as in §3.3.
- Five Playwright journeys, **16 tests**: login (5), customer creation (3),
  solution case (3), expert flow incl. restricted-note confidentiality (4),
  local email via Mailpit (1). Serial workers; Mailpit-unreachable → the
  email spec skips loudly rather than silently passing.

### Security (executed verifications)
| Control | Evidence |
|---|---|
| Login brute-force limit (5 fails/15 min, key `ip\|email`) | **EXECUTED:** `401,401,401,401,401,429`; legit login 200 after |
| JWT fail-loud (prod: missing/<32-char secret → throw), HS256 pinned, tamper rejection | **TESTED:** `jwt.test.ts` 6/6 |
| Cookie flags (HttpOnly, SameSite=Lax, Secure in prod, epoch clear) | **TESTED:** `jwt.test.ts` |
| CSP (evidence-shaped `'self'`), HSTS 1y + upgrade-insecure in prod | **EXECUTED** on `/login`; 8/8 E2E re-run under it; prod branch CONFIG-ONLY |
| Admin user directory RBAC (`admin:manage_users`) | **EXECUTED:** commercial 403 / anon 401 / admin 200, 7 accounts, zero hash material |
| No secrets in production client bundle | **EXECUTED:** no `TelecomDemo2026`, no `$2[aby]$`, no seed constants in `.next/static` |
| IDOR/record scoping per role | **TESTED:** 19 tests incl. deterministic store-backed fixture |
| SQL injection / XSS / CORS | **VERIFIED:** parameterised repository only; zero `dangerouslySetInnerHTML/innerHTML/eval`; no CORS surface |
| Audit log append-only | **TESTED:** UPDATE/DELETE rejected by store |
| Dev-only surfaces (`/api/dev/*`, personas) | **TESTED:** 403 in prod guard, `@example.test`-only in E2E |

Full detail: `SECURITY-OVERHAUL.md` (SEC-01…SEC-19, residual risks R1–R9).

### RBAC, UX, observability
- Server-side `ApiGuard` (permission + record scope) with uniform non-leaking
  404s; dashboard no longer fetches routes its role can't read (F-UX-01);
  decorative fake notification Bell **removed** rather than faked (F-UX-03);
  section-level completeness indicator derived from real data (F-UX-02:
  8 bilingual sections, `completeness_percentage` recomputed on every save);
  ready + liveness probes live (F-OPS-01 partial).

### Docs truth pass (REM-OH-013)
- README (Option-C section, service table, tree, Known Limitations),
  ARCHITECTURE diagram (`PostgreSQL 16 (prod) / PGlite (dev)`, reserved
  Redis, metadata-only documents) and compose (SMTP wiring + `APP_URL`,
  phantom `STORAGE_*` vars removed) now match the implemented reality.

## 5. Test & gate state (all executed 2026-11-03; re-run 2026-11-04 after REM-OH-015)

| Gate | Result |
|---|---|
| `tsc --noEmit` | **0 errors** |
| `eslint --max-warnings=0` | **0 warnings** |
| Vitest | **76/76** (9 files: persistence, notifier, IDOR, RBAC, state machine, qualification, completeness, JWT contract, **bootstrap admin**; was 65/65 pre-REM-OH-015) |
| Custom business-rule harness | **26/26** |
| Playwright E2E | **19/19 — twice consecutively** (2026-11-04, incl. 3 new admin journeys; was 16/16 ×2 post-recovery) |
| `next build` | **exit 0** (clean `.next`, dev-guard pass-through with ports free) |
| Production bundle secret scan | clean (incl. no bootstrap email / demo password / bcrypt hash in `.next/static`) |
| Live probes | login 200 (demo + founding admin), wrong password 401, rate-limit 429, admin RBAC (commercial 403), ready 200, Mailpit 200, completeness round-trip |

## 6. Security findings (summary of `SECURITY-OVERHAUL.md`)

- **Fixed & verified:** data/audit loss on restart (SEC-01), login
  unreliability root cause (SEC-02), IDOR/queue divergence (SEC-03),
  seed credentials in client bundle (SEC-04), no brute-force limit (SEC-05),
  no CSP/HSTS (SEC-06), JWT fail-open risk (SEC-07), mail config (SEC-09).
- **Verified, no finding:** SQL injection (SEC-10), XSS (SEC-11), CORS
  (SEC-16), secrets in working tree (SEC-13), audit integrity (SEC-14),
  dev surfaces in prod (SEC-19).
- **Mitigated/partial with documented residual:** CSRF (SameSite=Lax +
  JSON-only, no token — SEC-12), file uploads (metadata + `PENDING_SCAN`,
  no scanner — SEC-15), error correlation IDs missing (SEC-17), CI for
  overhaul commits unverified (SEC-18).

## 7. Functional gaps (detail in `FUNCTIONAL-GAPS.md`)

50-area assessment: **~28 Implemented · ~16 Partial · ~6 Missing.**
The gaps that matter most:
- **G-01** account-management write APIs — **closed 2026-11-04 (REM-OH-015)**:
  `POST/PATCH /api/admin/users` + provisioning UI + founding bootstrap
  administrator are live and E2E-tested (residual: no invitation/reset email
  flow — see G-03).
- **G-02** catalog entity/admin/versioning missing (F-CAT-01) — BOM JSONB
  snapshots mitigate historical drift; product names remain demo strings.
- **G-03** password reset / MFA absent (local auth scope).
- **G-05** metrics / request IDs / structured error logs missing.
- **G-06** backup/restore missing (blocks any production verdict).
- **G-12** `TESTING.md` / `DEPLOYMENT.md` missing.
- **Deliberately not built (by design, not gaps):** pricing/eligibility/
  coverage/licensing facts (no company data supplied — mechanisms only,
  nothing invented), CRM/ERP/ticketing/AI-assistant features, any
  replacement of specialist judgement.

## 8. Outstanding risks

| # | Risk | Before which tier |
|---|---|---|
| R1 | Nonce-based strict CSP not implemented (`'unsafe-inline'` kept for Next RSC bootstrap) | Staging |
| R2 | No explicit CSRF token/`Origin` check | Staging hardening |
| R3 | Rate limiter is per-process (single instance only) | Multi-instance deploy |
| R4 | Docker/compose never executed here (no Docker CLI) | First compose up elsewhere |
| R5 | Production `next start`/HSTS/mail branch not run live | Staging deploy |
| R6 | **CI has not seen the overhaul commits (local, unpushed)** | First push = CI acceptance run |
| R7 | Document uploads: no malware scanner, metadata-only | Real-customer documents |
| R8 | No metrics/request IDs | Observability pass |
| R9 | No backup/restore procedure | **Production** |
| — | a11y (labels/role=tab/role=dialog) & i18n coverage partial/unverified; §23 per-screen audit open; perf/responsiveness UNKNOWN | Staging |

## 9. Readiness verdict

### INTERNAL TEST READY

**Why this tier:** all P0/P1 defects are closed with executed evidence;
the four required E2E journeys (login, customer, case, expert flow incl.
confidentiality) plus local email and admin RBAC provisioning are green
19/19 twice consecutively (2026-11-04; 16/16 twice before the admin
journeys were added); security controls
carry executed or tested verifications; data persists across restarts; the
audit trail is durable and append-only; docs now match reality. The system
is stable and honest enough for internal users to exercise daily presales
workflows end-to-end on a development deployment.

**Why NOT the next tier (STAGING READY) — concrete blockers:**
1. Push the commits and treat the first CI run as the acceptance gate (R6).
2. Execute `docker compose up` on a Docker-capable machine (R4).
3. Write + exercise a backup/restore procedure (G-06/R9).
4. Close catalog versioning (G-02) and
   `TESTING.md`/`DEPLOYMENT.md` (G-12). *(G-01 account management closed
   2026-11-04.)*
5. Run the WCAG 2.2 AA and FR/EN coverage audits (F-A11Y-02, F-I18N-01).
6. Verify the production branch live behind TLS (HSTS, SMTP relay, R1/R2).

**Why NOT PRODUCTION READY:** items above plus backup/restore, metrics,
document scanning, multi-instance rate limiting, and a staging soak.

---

### Appendix — deliverables index

| Document | Content |
|---|---|
| `docs/audits/FULL-OVERHAUL-AUDIT.md` | discovery inventory, login reproduction, spot-checks, findings register with re-audit status, verdict §7 |
| `docs/audits/OVERHAUL-REMEDIATION-LOG.md` | REM-OH-001…014 + final gate table |
| `docs/audits/SECURITY-OVERHAUL.md` | SEC-01…SEC-19 with evidence/verification legend, residual risks R1–R9 |
| `docs/audits/FUNCTIONAL-GAPS.md` | 50-area status table + G-01…G-13 + deliberate non-goals |
| `docs/audits/FULL-OVERHAUL-FINAL-REPORT.md` | this report |

**Commit history (local, not pushed):** `7f63eb3` → `8bf5b4c` → `ae43758` →
`f2baf8b` → `415cfa5` → `76eb098` → `b453793` → `28f665c` → `1027a5e` →
`a1b1262` → `84a7de2` (+ this final docs commit).
