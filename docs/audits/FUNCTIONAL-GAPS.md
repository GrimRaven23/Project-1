# Functional Gaps — Expected Features vs. Shipped Reality

**Scope:** master-prompt functional requirements for the telecom presales
qualification platform, assessed **after** the overhaul (2026-11-03).
**Status values:** **Implemented** (works, verified) · **Partial** (works
with stated limits) · **Missing** (absent) · **Broken** (present but
non-functional — none remain; all found broken were fixed, see
`OVERHAUL-REMEDIATION-LOG.md`).
**Verification:** E2E = Playwright journeys (16/16) · LIVE = executed probe
against the running app · UNIT/INTEG = suite (65 tests) · CI = GitHub
Actions (**UNVERIFIED for overhaul commits — not pushed**).

## Summary by area

| # | Area | Status | Verification |
|---|---|---|---|
| 1 | Login / logout / sessions | **Implemented** | E2E (5) + LIVE |
| 2 | Failed-login handling / brute-force protection | **Implemented** | LIVE (429 observed) |
| 3 | Disabled accounts | **Partial** | server-side 403 UNIT/CODE; not E2E-covered |
| 4 | Password reset / MFA | **Missing** | — (local auth has no reset flow; MFA not implemented, no OIDC/SSO configured) |
| 5 | Account management (admin create/activate/assign) | **Missing** | directory is read-only; no write APIs (req 10) |
| 6 | RBAC permission model + server-side enforcement | **Implemented** | UNIT (19-test IDOR matrix) + E2E |
| 7 | Self-privilege-escalation prevention | **Implemented (record layer)** | UNIT; HTTP-layer tests thin |
| 8 | Customer create / list / search | **Implemented** | E2E (3) + LIVE (debounced server search) |
| 9 | Contacts & sites on the customer workspace | **Partial** | models + case-level sites implemented; full workspace section audit (§20) not performed |
| 10 | Solution case lifecycle (create→qualify→expert→offer) | **Implemented** | E2E (6 across journeys) + state-machine UNIT |
| 11 | Optimistic concurrency (multi-user safety) | **Implemented** | INTEG (stale writer rejected) |
| 12 | Current vs desired environment separation | **Implemented** | structured `existingAssets` vs questionnaire "desired" fields; completeness panel labels both |
| 13 | Case completeness indicator (§24) | **Implemented** | UNIT (5) + LIVE (25% · 2/8; save stores computed value) |
| 14 | Structured requirements intake (telephony/network/Wi-Fi/security) | **Implemented** | questionnaire form + engine UNIT |
| 15 | Questionnaire **engine** (templates, conditional logic, versioning §35–36) | **Partial** | fixed structured intake works; no template/versioning layer |
| 16 | Existing-equipment inventory | **Partial** | category/manufacturer/model captured; lifecycle/warranty/install-date fields incomplete |
| 17 | Product/service catalog (read) | **Partial** | demo catalog page + BOM snapshots; data is labelled demo, not official |
| 18 | Catalog administration + versioning (§33–34) | **Missing** | no catalog entity, no admin CRUD, no versioning (F-CAT-01) |
| 19 | Qualification engine (explainable) | **Implemented** | UNIT (rules incl. expert-escalation triggers); bilingual summaries; missing-info flags |
| 20 | Configurable business rules (§41) | **Partial** | rules live in swappable modules, but not admin-configurable; official telecom rules absent (by design — not invented) |
| 21 | Expert request workflow end-to-end | **Implemented** | E2E (4) + LIVE |
| 22 | Expert context auto-assembly (§38) | **Implemented** | request payload carries customer/case/domain/priority/deadline |
| 23 | Restricted expert notes confidentiality (§39) | **Implemented** | E2E proves absence from commercial UI **and** API |
| 24 | BOM generation (server-computed) | **Implemented** | API route computes totals server-side; UNIT harness |
| 25 | BOM CSV export | **Implemented** | client-side CSV (RBAC-gated view; export itself not audited) |
| 26 | Offer preparation + approval workflow | **Implemented** | `offers:approve` enforced server-side + state machine UNIT |
| 27 | Pricing / eligibility / compatibility facts | **Missing (intentionally)** | no official company data supplied — mechanisms only, gaps marked (§136) |
| 28 | Document upload | **Partial** | validated metadata + `PENDING_SCAN`; no malware scanner, no byte store (SEC-15) |
| 29 | Notifications: email | **Implemented** | E2E (1) + LIVE (Mailpit) + UNIT |
| 30 | Notifications: in-app feed | **Missing** | fake Bell removed rather than faked (F-UX-03) |
| 31 | Dashboard from real data | **Implemented** | LIVE; no fake counters; permission-gated queue panel |
| 32 | Search (customers/cases/audit) | **Partial** | server search on customers; status filter on cases; audit scoped search; no cross-entity search, no sorting/pagination |
| 33 | Empty / loading / error / denied states | **Implemented** | per-page states observed LIVE + E2E |
| 34 | Audit log (append-only) + audit viewer | **Implemented** | INTEG (UPDATE/DELETE rejected) + viewer with scoped search; dedicated date/user filters partial |
| 35 | FR/EN internationalization | **Partial** | framework + switch + persistence work; full-string coverage unverified (F-I18N-01) |
| 36 | Accessibility (WCAG 2.2 AA) | **Partial** | known gaps: labels, `role=tab`, `role=dialog` (F-A11Y-02) |
| 37 | Health endpoints (liveness/readiness) | **Implemented** | LIVE (200 with db+migrations detail) |
| 38 | Metrics / request IDs / structured API-error logs | **Missing** | F-OPS-01 residual |
| 39 | Unit + integration tests | **Implemented** | 65 tests green (auth, RBAC, IDOR, persistence, engine, state machine, completeness, notifier) |
| 40 | E2E journeys (§76–81) | **Implemented** | 16/16 incl. the four required + local email |
| 41 | Disabled-user & session-expiry E2E (§77) | **Missing** | scenarios not covered by journeys |
| 42 | CI fail-closed pipeline | **Partial** | inherited pipeline fail-closed & historically green; **overhaul commits not pushed → CI unverified for them** |
| 43 | Docker image / compose orchestration | **Partial** | multi-stage non-root Dockerfile + compose reviewed; never executed here (no Docker CLI) |
| 44 | Environment separation (local/dev/staging/prod) | **Implemented (config)** | env-gated mail, DB fail-closed in prod, dev-only routes; staging not provisioned |
| 45 | Backup / restore | **Missing** | no documented/tested procedure (blocks PRODUCTION READY) |
| 46 | Incident response runbook | **Partial** | `docs/security/SECURITY.md` + `docs/security/THREAT-MODEL.md` exist; no incident playbook per scenario (§118) |
| 47 | Data export (customer/case summary, PDF) | **Partial** | BOM CSV only |
| 48 | First-run / empty-database acceptance | **Implemented (dev)** | empty states verified; production seeding refused by code gate (CODE) |
| 49 | Documentation set (§102) | **Partial** | README, ARCHITECTURE, SECURITY, RBAC, DATABASE, CI-CD, VERSIONING, THREAT-MODEL present — **`TESTING.md` and `DEPLOYMENT.md` missing** |
| 50 | SemVer + changelog | **Implemented** | `v1.0.0` released; changelog maintained (CI-verified historically) |

## The gaps that matter most (actionable)

### G-01 — Account management APIs are missing (req 10) — **Implemented**

Administrators can **view** the live user directory and the RBAC matrix,
but there is no invite/create, activate/deactivate, suspend, team or role
assignment API or UI. Consequence: provisioning a real user today means
seeding the database. Recommended next: `POST/PATCH /api/admin/users`
behind `admin:manage_users` with audit events, plus activate/deactivate
toggles building on the existing `isActive` column (login already enforces
it).

> **Status update (2026-11-04) — Implemented.** `POST /api/admin/users`
> (zod-validated, bcrypt cost 10, ≥12-char passwords, 409 on duplicate email,
> audit `ADMIN_USER_CREATED`) and `PATCH /api/admin/users/[id]` (role /
> isActive / profile / password, audit `ADMIN_USER_UPDATED`) are live behind
> `admin:manage_users`, with server-side self-lockout guards (cannot
> deactivate self / change own role) and a last-manager guard (409 if the
> update would leave zero `admin:manage_users` holders). The `/admin` page
> gained a properly-labelled provisioning form and per-row role-select +
> activate/deactivate controls (own row excluded). A **founding bootstrap
> administrator** (`admin@telcoqualify.local`, env-overridable) is created as
> the FIRST row of every store before demo seeding — production fails loud
> when the store is empty and `BOOTSTRAP_ADMIN_*` variables are missing.
> Covered by `src/core/storage/bootstrap-admin.test.ts` (11 tests) and
> `e2e/admin.spec.ts` (3 journeys). Residual: no invitation/reset email flow
> (still G-03) and no team/organisation concept (out of scope).

### G-02 — Catalog entity, administration and versioning (§31–34) — **Missing** (F-CAT-01)

Products exist only as (a) a demo catalog page and (b) hardcoded demo
product names inside `qualification-engine.ts` BOM suggestions. There is no
`products` table, no lifecycle/prerequisite/compatibility attributes, no
admin CRUD, and no versioning. Mitigation in place: BOM lines are stored as
**JSONB snapshots on the case**, so historical cases keep their line items
verbatim even if catalog data changes later. Required before real
catalog use: a versioned catalog import/admin mechanism (no company data
was supplied — none was invented).

### G-03 — Password reset / account lifecycle for local auth — **Missing**

No reset flow, no invitation flow, no MFA. Login, logout, expiry (24h
token), disabled-account refusal and brute-force limiting exist. MFA and
OIDC/OAuth2 compatibility were not built (no IdP in scope) — the JWT layer
is standard-shaped, so an OIDC front can be added without redesign.

### G-04 — In-app notification feed — **Missing**

Email is the notification channel (implemented, E2E-tested). The decorative
navbar Bell was removed rather than faked; a real bell requires a
`/api/notifications` feed first.

### G-05 — Observability: metrics, request IDs, structured API-error logs — **Missing** (F-OPS-01 residual)

Readiness/liveness exist and are live-verified. No metrics endpoint, no
correlation IDs on user-facing errors ("Reference: req-id"), no structured
error logger.

### G-06 — Backup/restore procedure — **Missing**

No documented or tested backup/restore for either datastore. Blocks any
PRODUCTION READY verdict (master prompt §117).

### G-07 — Search, sorting, pagination — **Partial**

Customers: server-side debounced search. Cases: status filter chips.
Audit: scoped search. No sort controls, no pagination anywhere (fine at
current data volumes; needed before large tenants).

### G-08 — i18n coverage unverified — **Partial** (F-I18N-01)

FR/EN resources, immediate switching and browser persistence work; a
string-coverage audit of every screen (including error and accessibility
labels) has not been executed.

### G-09 — Accessibility known gaps — **Partial** (F-A11Y-02)

Form label association, `role="tab"`/`aria-selected` on the custom Tabs,
`role="dialog"`/`aria-modal` on modals. E2E selectors already document the
gaps.

### G-10 — Questionnaire template engine & versioning (§35–36) — **Partial**

The intake is a structured, typed questionnaire (telephony, Internet/WAN,
Wi-Fi, security) with conditional UI behaviour, but questions are compiled
into code: no template table, no per-question versioning, so a future
question change would not snapshot historical cases' template context
(answer values themselves are stored per case and are preserved).

### G-11 — Test-coverage gaps — **Partial**

E2E lacks disabled-user and session-expiry scenarios (§77); HTTP-layer
rate-limit and self-escalation tests are thin (F-TEST-02) — the rate limit
itself was verified by live probe, not by an automated HTTP test.

### G-12 — Documentation set gaps — **Partial**

`TESTING.md` and `DEPLOYMENT.md` (named in req 102) do not exist; the
remaining set matches reality after this overhaul's truth pass.

### G-13 — CI/CD verification for the overhaul — **Partial**

Pipeline is fail-closed and historically green (Gitleaks/CodeQL/Trivy,
lockfile, build, tests, E2E where feasible), but every overhaul commit is
**local and unpushed** — CI has not yet observed them. First push must be
treated as the CI acceptance run (req 133).

## What is deliberately not built (business-scope decisions, not gaps)

- **Pricing, eligibility, coverage, licensing, firewall-sizing facts** —
  no official company data was provided; building the *mechanisms*
  (configurable rules modules, snapshot BOM, marked gaps) without
  inventing facts (§136).
- **CRM/ERP/ticketing/helpdesk/AI-assistant features** — out of scope by
  design (§1); specialists remain authoritative over complex engineering
  decisions (§137).
- **Replacements for specialists** — the expert workflow routes,
  contextualises and records specialist input; it does not automate
  engineering judgement (§40–41).
