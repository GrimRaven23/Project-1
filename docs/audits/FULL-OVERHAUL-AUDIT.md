# Full-System Overhaul Audit

**Project:** TelcoQualify Enterprise — telecom / ISP commercial presales qualification platform
**Audit date:** 2026-10-24
**Auditor method:** Phase 0 discovery + live reproduction against a running dev server (`http://localhost:3001`)
**Baseline commit:** `872c775` (branch `main`)

## How to read this audit

Ratings reflect **what was actually verified in this pass**, not what code presence implies.

| Rating | Meaning |
|---|---|
| `PASS` | Verified working by execution (browser or API) in this pass. |
| `PARTIAL` | Works in the tested path but with verified gaps, or statically present but not fully exercised. |
| `FAIL` | Verified not to work, or verified to be structurally defective. |
| `MISSING` | No implementation exists anywhere in the repository. |
| `INSECURE` | Verified security weakness. |
| `BROKEN` | Verified broken behavior. |
| `UNKNOWN` | Not testable in this environment or not yet exercised. **Not a pass.** |

Evidence lines prefixed `VERIFIED` were executed during this audit. Evidence prefixed `PRIOR` comes from the previously completed remediation pass (commits `bdd3f9d`…`872c775`, all CI green) and was re-confirmed where cheap to re-confirm.

---

## 1. Executive summary of findings

> **Update 2026-10-24 (post-remediation):** findings 1 and 2 below are
> **FIXED and verified** — SQL persistence (REM-OH-001, commit `8bf5b4c`) and
> the email/notification subsystem (REM-OH-003, commit `f2baf8b`). E2E coverage
> (finding under §6 F-TEST-01) is now 16 green journeys (commit `76eb098`),
> which also surfaced and fixed a P1 workflow defect (F-WF-01, expert triage
> dead-end). Findings are kept below in their Phase-0 wording as the audit
> record. Current ratings: see §2; current verdict: §7.

Three findings dominated this audit:

1. **Storage is in-memory only.** `src/core/storage/database.ts` contains zero filesystem or database calls; no `pg`/`prisma`/`sqlite`/`redis` package exists in `package.json`. The `docker-compose.yml` Postgres 16 and Redis 7 services are declared but **unused by the application**. Every customer, case, expert request and audit entry is lost on process restart. This alone blocks any production verdict.
2. **Email has no implementation at all.** No `nodemailer`, no SMTP client, no mail templates, no notification abstraction anywhere in the repo (`grep SMTP|nodemailer|sendMail|transporter|MAIL_` → 0 matches). The known "broken localhost email" is not a misconfiguration — the feature does not exist.
3. **The reported "login failure" is not an application defect.** It was reproduced and root-caused: an orphaned `next dev` process held port 3000 while a second server auto-fell-forwarded to port 3001; both shared one `.next` directory; the orphan served stale HTML referencing rewritten chunk URLs → all client JS 404'd with `text/plain` MIME → React never hydrated → the login form had no event handlers → native GET form submit to `/login?`. Against a healthy server, login works in the real browser (see §4). The port-fallback + shared-`.next` hazard is nonetheless a real DX defect and is logged as a finding.

---

## 2. Rating summary

| # | Area | Rating | Evidence (abbreviated) |
|---|---|---|---|
| 1 | Frontend | PARTIAL | Pages render and hydrate; several UX gaps, i18n coverage unverified |
| 2 | Backend (API routes) | PASS | All exercised routes behaved per contract (VERIFIED) |
| 3 | API consistency/errors | PARTIAL | Zod messages surfaced raw to client; no pagination contract everywhere |
| 4 | Database / persistence | **FAIL** | In-memory `Map` store, zero persistence calls (VERIFIED) |
| 5 | Database integrity/constraints | UNKNOWN | No real DB → no DB constraints exist to test |
| 6 | Migrations | **MISSING** | No migration tooling, no schema files |
| 7 | Authentication | PASS | Browser login 200 + redirect; logout/session via HttpOnly cookie (VERIFIED) |
| 8 | Login reliability (DX) | **FAIL** | Port-fallback + shared `.next` produced total client-JS failure (VERIFIED root cause) |
| 9 | Sessions | PASS | HttpOnly `telco_token`; unauthenticated `/api/auth/me` → 401 (VERIFIED) |
| 10 | RBAC / authorization | PASS | `/api/experts`, `/api/audit` → 403 for Commercial Agent; owner derived from session (VERIFIED) |
| 11 | IDOR / privilege escalation | PARTIAL | Server-side `ApiGuard` on all inspected routes; no automated escalation test suite found |
| 12 | Account management (admin) | PARTIAL | Admin page + roles exist; invite/activate/suspend flows unverified |
| 13 | Sessions security | PASS | JWT signed, never in body/localStorage (PRIOR + code inspection) |
| 14 | Email | **MISSING** | Zero mail code in repository (VERIFIED) |
| 15 | Notifications | **MISSING** | No `notify()` abstraction, no in-app notification store found |
| 16 | Customer management | PASS | Create 201, duplicate VAT 409, list 4 records (VERIFIED) |
| 17 | Customer workspace (contacts/sites) | PARTIAL | API routes exist (`/contacts`, `/sites`); UI completeness unverified |
| 18 | Solution cases | PARTIAL | API + pages exist; exercised `GET /api/cases` 200 (VERIFIED); full lifecycle untested |
| 19 | Questionnaires | UNKNOWN | Not exercised in this pass |
| 20 | Telephony intake | PARTIAL | Domain types present; completeness of UI unverified |
| 21 | Network / Internet intake | PARTIAL | Same as above |
| 22 | Wi-Fi intake | PARTIAL | Same as above |
| 23 | Security/firewall intake | PARTIAL | Same as above |
| 24 | Existing equipment inventory | UNKNOWN | Not audited in this pass |
| 25 | Catalog / products | PARTIAL | `/api/catalog` exists; demo-labelled seed rows; no official data |
| 26 | Catalog versioning | **MISSING** | No versioning mechanism found |
| 27 | Expert workflow | PARTIAL | Queue endpoint + RBAC verified; end-to-end request→review flow untested |
| 28 | Qualification engine | PASS | `qualification-engine.test.ts` green (PRIOR: 26 custom + 30 Vitest all pass) |
| 29 | BOM / offer | UNKNOWN | Routes exist; not exercised |
| 30 | Documents | UNKNOWN | Upload route exists; MIME/size/access controls not tested |
| 31 | Search / filtering | PARTIAL | Client-side search inputs present; server-side search unverified |
| 32 | Audit logging | PASS | Customer create audit-logged; viewer correctly 403-gated for Commercial (VERIFIED) |
| 33 | Localization (FR/EN) | PARTIAL | `en.ts`/`fr.ts` present; per-string coverage not audited → coverage UNKNOWN |
| 34 | Accessibility | **PARTIAL → verified gaps** | Login a11y tree OK (VERIFIED); but `<label>` elements are not associated with their inputs (`getByLabel` cannot resolve them), the custom `TabsTrigger` renders a plain `<button>` with no `role="tab"`/`aria-selected`, and the `Modal` has no `role="dialog"`/`aria-modal` (all VERIFIED via E2E selector attempts 2026-10-24). No automated a11y scan run. |
| 35 | Responsiveness | UNKNOWN | Not exercised across viewports this pass |
| 36 | Performance | UNKNOWN | No measurement harness; no bundle/API budget |
| 37 | Testing | PASS | 7 Vitest files 53/53 + custom runner 26/26 (VERIFIED this pass) |
| 38 | E2E | **PASS** | Playwright installed; **16/16 journeys green** (login, customer, case, expert flow incl. restricted-note confidentiality, local email via Mailpit) — VERIFIED 2026-10-24 |
| 39 | Dependencies | PASS | PRIOR: `audit-gate` PASS, postcss advisory eliminated via override, zod 4.6.7 |
| 40 | CI | PASS | PRIOR: Quality Gate, Security & SAST, Daily Audit all green; Docker build job added |
| 41 | CI fail-closed behavior | PARTIAL | Config is fail-closed (PRIOR); "CI actually detects failures" not re-tested this pass |
| 42 | CD / release | PARTIAL | `v1.0.0` published with SBOM (PRIOR); no staging/production promotion exists |
| 43 | Docker | PASS | Multi-stage, non-root, dev-deps builder fix (VERIFIED in CI build) |
| 44 | Infrastructure/compose | **INSECURE-ish / FAIL** | Postgres+Redis declared but unused — misleading infrastructure contract |
| 45 | Observability | PARTIAL | `/api/health/liveness` 200 (VERIFIED); **`/api/health/ready` → 404**, no metrics, no request IDs observed |
| 46 | Security headers | PARTIAL | `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` present (VERIFIED); **no CSP, no HSTS** |
| 47 | Secrets management | PASS | PRIOR: secret scan green; no hardcoded credentials found this pass |
| 48 | Documentation | PASS | 12 docs + 7 prior audits present; overhaul deliverables created by this pass |
| 49 | Versioning / changelog | PASS | SemVer `1.0.0`, single source in `package.json` (PRIOR) |
| 50 | Production readiness | **FAIL** | No persistence, no email, no E2E, no ready-probe → see verdict §7 |

---

## 3. Phase 0 discovery inventory (verified)

- **Application:** single Next.js 15.5.28 App Router app, 9,515 LOC / 76 TS files under `src/`.
- **Runtime dependencies (9):** `bcryptjs`, `clsx`, `jsonwebtoken`, `lucide-react`, `next`, `react`, `react-dom`, `tailwind-merge`, `zod`.
- **API routes:** 23 route handlers under `src/app/api/` (auth, customers, cases, catalog, experts, audit, documents, bom, offer, qualify, dev personas, health).
- **Storage:** `src/core/storage/database.ts` — in-memory `Map` stores; `SEEDING_ENABLED` guarded by `NODE_ENV`.
- **Seeds:** `src/core/storage/seed-data.ts` — 7 deterministic `@example.test` personas, `(Demo)`-labelled customers/cases. No random realistic identities found.
- **Security modules:** `api-guard.ts`, `rbac.ts`, `data-masking.ts`.
- **Tests:** 4 Vitest suites (`qualification-engine`, `api-guard`, `rbac`, `case-state-machine`) + `scripts/test-runner.mjs` (178 lines).
- **i18n:** `src/lib/i18n/{context.tsx,en.ts,fr.ts,types.ts}`.
- **CI:** `.github/workflows/{ci.yml, security.yml, daily-security.yml, release.yml}`.
- **Docker:** `docker/Dockerfile` (multi-stage, non-root), `docker/docker-compose.yml` (app + postgres + redis — **db/redis unused**).
- **Debt markers:** no `TODO`/`FIXME`/`HACK` found in `src/**` (only benign `placeholder=` input attributes).
- **Absent:** E2E framework, mail, migrations, ORM/DB driver, metrics, notification service.

---

## 4. Login root cause — reproduction record (VERIFIED)

**Claim under test:** "login does not work."

**Reproduction attempt 1 (against `localhost:3000`):** page SSR'd, but every client chunk failed:

```
GET /_next/static/chunks/main-app.js → 404, served as text/plain
"Refused to execute script ... strict MIME type checking is enabled"
GET /login? → native GET form submit (no JS handlers attached)
```

**Root cause:** process inventory showed **two** dev servers:

| Port | PID | Started | Status |
|---|---|---|---|
| 3000 | 22220 | 15:33 | orphan from an earlier timed-out shell, serving stale HTML |
| 3001 | 5300 | 15:42 | healthy server, logged `⚠ Port 3000 is in use ... using available port 3001` |

Both processes shared one `.next` directory. The healthy server rewrote build output; the orphan kept serving HTML referencing already-deleted chunk URLs → 404s → **React never hydrated → login form inert → native submit**.

**Resolution/verification:** killed PID 22220, retested against port 3001 in a real browser:

```
POST /api/auth/login → 200 {"success":true,"user":{...COMMERCIAL_AGENT...}}
GET  /api/cases → 200
redirect → http://localhost:3001/   (logged-in dashboard)
```

**Verdict:** authentication implementation is functional; the reported failure is an **environmental/DX defect** — `next dev` port-fallback plus a shared `.next` between concurrent processes produces a silently broken app. Logged as a finding (§6, `F-DX-01`): the project must detect/forbid concurrent dev servers and document a single-start procedure.

---

## 5. Core workflow spot-checks (VERIFIED)

| Step | Result |
|---|---|
| Unauthenticated `GET /api/customers` | **401** ✓ |
| Login (browser + API) | **200**, correct role payload ✓ |
| `GET /api/customers` (authenticated) | 200, total=3 seeded `(Demo)` customers ✓ |
| `POST /api/customers` (valid schema) | **201**, `CUST-MVMLDX27`, owner = session user ✓ |
| `POST /api/customers` (duplicate VAT) | **409** with existing customer name ✓ |
| Mass-assignment probe (`accountManagerId` not accepted from body) | Owner correctly derived from session ✓ |
| `GET /api/experts` as Commercial Agent | **403** — correct (role lacks `expert_requests:view_queue`) ✓ |
| `GET /api/audit` as Commercial Agent | **403** — correct (role lacks `audit:view`) ✓ |
| `GET /api/health/liveness` | 200 with version/uptime ✓ |
| `GET /api/health/ready` | **404 — endpoint missing** ✗ |

Known minor waste: the dashboard fires `GET /api/experts` even for roles that always receive 403.

---

## 6. Findings register (pre-remediation)

| ID | Area | Severity | Summary |
|---|---|---|---|
| F-DB-01 | Persistence | **P0 / CRITICAL** | All data in process memory; lost on restart; no DB driver in dependencies. |
| F-DB-02 | Infrastructure | **P1 / HIGH** | `docker-compose.yml` advertises Postgres+Redis the app never connects to — misleading contract for every future developer. |
| F-MAIL-01 | Email | **P1 / HIGH** | No mail subsystem of any kind; no notification abstraction. |
| F-DX-01 | Developer experience | **P1 / HIGH** | `next dev` port-fallback + shared `.next` silently breaks client JS (root-caused login failure). **Second instance confirmed 2026-10-24:** running `npm run build` while `npm run dev` was live overwrote `.next` and crashed the dev server with `Cannot find module './chunks/vendor-chunks/next.js'`. Fix requires: single-start guard + build/dev separation (separate `distDir` or documented stop-first workflow). |
| F-OPS-01 | Observability | **P2 / MEDIUM** | No `/health/ready`, no metrics, no request/correlation IDs, no structured-logger audit of API errors. |
| F-SEC-01 | Security headers | **P2 / MEDIUM** | No Content-Security-Policy; no HSTS (deployment-dependent, must be verified behind TLS). |
| F-TEST-01 | Testing | ~~P1 / HIGH~~ **CLOSED** | ~~Zero E2E coverage.~~ Five Playwright journeys (16 tests) now green incl. the four required journeys + local email. Commit `76eb098`. |
| F-WF-01 | Workflow | **P1 / HIGH** → **FIXED** | Expert triage queue was a dead end: specialists saw unassigned OPEN requests in `/api/experts` but every case read/respond 404'd because `canAccessCase` required an existing assignment. Found by E2E, fixed in `76eb098` (see REM-OH-006). |
| F-A11Y-02 | Accessibility | **P3 / LOW** | Form labels lack `htmlFor`/`id` association; custom Tabs have no `role="tab"`/`aria-selected`; Modal lacks `role="dialog"`/`aria-modal` (VERIFIED via E2E selector failures). |
| F-TEST-02 | Testing | **P2 / MEDIUM** | No automated IDOR/privilege-escalation test suite despite server-side guards existing. |
| F-UX-01 | Frontend | **P3 / LOW** | Dashboard requests a route it is not permitted to read (guaranteed 403 noise). |
| F-UX-03 | Frontend | **P3 / LOW** | Navbar notification Bell is decorative: hardcoded `animate-ping` dots with no backing data — a fake counter (violates "no fake metrics"). |
| F-UX-02 | Information completeness | **P2 / MEDIUM** | Case/customer pages' information completeness not yet audited against the "7 questions" checklist (§23 of master prompt). |
| F-I18N-01 | Localization | **P3 / LOW** | FR/EN resources exist but full-string coverage is unverified (UNKNOWN). |
| F-CAT-01 | Catalog | **P2 / MEDIUM** | No catalog versioning → historical cases could lose context when products change. |
| unknown | Documents, BOM/offer, questionnaires, equipment, search, admin flows, responsiveness, performance | — | Not exercised in Phase 0; carried into Phase 1 audit as **UNKNOWN**. |

---

## 7. Production readiness verdict (current state)

**NOT READY** — but the original five blockers have moved: persistence (P0),
email (P1), and E2E (P1) are **closed and verified** (see
`OVERHAUL-REMEDIATION-LOG.md` REM-OH-001/003/006/007). The E2E journeys also
caught and fixed a P1 workflow defect (expert triage dead-end).

Remaining blockers before an INTERNAL TEST READY verdict:

1. **F-DX-01** — dev-server shared-state hazards (three verified instances;
   a fresh developer can still hit a silently broken app or a misleading
   "broken login"). (P1)
2. **F-OPS-01** — no `/health/ready` probe; cannot be operated. (P2)
3. **F-SEC-01** — no CSP, no HSTS. (P2)
4. **Information completeness** — product/catalog data is demo-only and
   unversioned (F-CAT-01); customer/case workspace completeness (F-UX-02) not
   yet audited against the presales checklist. (P2)

What is genuinely solid and must be preserved: server-side `ApiGuard` + RBAC
with verified 401/403 behavior (including restricted expert notes never
reaching commercial roles in UI **or** API — E2E-proven), HttpOnly-cookie
sessions, DB-level duplicate/concurrency protection, append-only audit log,
data surviving process restarts, local email via Mailpit, 16 green E2E
journeys, green CI with fail-closed gates, non-root multi-stage Docker,
dependency audit gate, SemVer release with SBOM, and FR/EN i18n.

---

*This document is updated as remediation proceeds; ratings marked UNKNOWN are re-tested, not assumed, in later phases.*
