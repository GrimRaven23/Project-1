# Deployment Guide — Vercel + Managed PostgreSQL

This is the step-by-step playbook for putting TelcoQualify Enterprise on the
public internet with the repository's own automation: **push to `main` → GitHub
Actions → Vercel**, running against a managed PostgreSQL database.

- The generic environment/variable reference lives in the root
  [README §Deployment Guide](../../README.md#-deployment-guide).
- Day-to-day development is covered by [DEVELOPMENT.md](DEVELOPMENT.md);
  pipeline internals by [CI-CD.md](CI-CD.md).

---

## 1. How deployment works in this repository

| Workflow | Trigger | What it does |
|----------|---------|--------------|
| `ci.yml` — CI Quality Gate | push / PR to `main` | typecheck, lint, unit/integration tests, production build, Playwright E2E |
| `security.yml` — Security & SAST | push / PR / schedule | Gitleaks, CodeQL, Trivy (gating) |
| `deploy-vercel.yml` — Deploy to Vercel | push to `main` | deploys the production build — **and deliberately no-ops with a visible notice until the `VERCEL_TOKEN` secret exists** |

The deploy workflow has two modes:

- **Recommended — full secrets (`VERCEL_TOKEN` + `VERCEL_ORG_ID` + `VERCEL_PROJECT_ID`):**
  `vercel pull` → `vercel build --prod` → `vercel deploy --prebuilt --prod`.
  The build happens in the CI runner with the repo's own `npm run build`
  (including `dev-guard` and the full test-free production bundle), and only
  the artifact is uploaded — deterministic and auditable.
- **Minimal (`VERCEL_TOKEN` only):** `vercel deploy --prod --yes` lets the
  Vercel CLI build in the cloud with the project's framework defaults.

Production is **fail-closed by design** — the app refuses to start unless:

| Requirement | Why |
|-------------|-----|
| `DATABASE_URL` set | no silent fallback to an embedded file datastore in production |
| `JWT_SECRET` ≥ 32 chars | session signing; no built-in production default |
| `BOOTSTRAP_ADMIN_EMAIL` + `BOOTSTRAP_ADMIN_PASSWORD` **while the store is empty** | otherwise there would be no way to sign in (`SECURITY FAULT` on boot) |
| `SMTP_HOST` + `SMTP_FROM` (and both of `SMTP_USER`/`SMTP_PASSWORD`, or neither) — **or** `SMTP_DISABLED=1` | no half-configured mail relay in production |

A fresh deployment **starts empty**: exactly one founding **ROOT**
administrator, zero demo fixtures (`ALLOW_DEMO_DATA` is off everywhere by
default).

---

## 2. One-time setup

### Step 1 — Create the Vercel access token

You create this; it is never minted or stored by the repository.

1. Sign in at [vercel.com](https://vercel.com) (using the GitHub account that
   owns `GrimRaven23/Project-1` keeps scopes simple).
2. **Account Settings → Tokens → Create Token** (direct link:
   `https://vercel.com/account/tokens`).
3. Name it `telcoqualify-github-actions`, scope it to your account (or team),
   expiry per your policy (rotate before it expires).
4. Copy it **immediately** — the value is shown only once.

> The token is a credential for your whole Vercel scope. Treat it like a
> password: it goes only into GitHub Actions secrets (Step 4), never into the
> repository, never into chat logs you care about.

### Step 2 — Create the database (if you don't have one)

Any PostgreSQL 14+ reachable from Vercel works. Two common routes:

**Option A — Neon (via the Vercel Marketplace)**

1. vercel.com → **Storage → Create Database → Neon → Create**.
2. Choose a region close to your Vercel deployment region.
3. Copy the connection string (use the **pooled** URL — the app runs in
   serverless functions and pooled connections avoid exhausting Postgres
   connections).

**Option B — any external PostgreSQL** (Supabase, AWS RDS, a VM, …):
create a database (e.g. `telcoqualify`) and a user with full rights to it,
then build the URL:
`postgresql://USER:PASSWORD@HOST:5432/telcoqualify?sslmode=require`.

You do **not** need to pre-create tables — the app applies all migrations on
first boot (tracked in `schema_migrations`). If you prefer to provision
upfront, the exact idempotent DDL is in [`sql/`](../../sql/) (see its
[README](../../sql/README.md)).

### Step 3 — Create the Vercel project and its environment variables

1. vercel.com → **Add New → Project** → import `GrimRaven23/Project-1` →
   framework preset **Next.js** → (Deploy now, or leave it — Step 5's push
   will deploy it).
2. **Project Settings → Environment Variables** → add for **Production**:

   | Name | Value |
   |------|-------|
   | `DATABASE_URL` | the connection string from Step 2 |
   | `JWT_SECRET` | `openssl rand -base64 48` (≥ 32 chars, keep it stable) |
   | `BOOTSTRAP_ADMIN_EMAIL` | the founding ROOT login, e.g. `root@your-company.com` |
   | `BOOTSTRAP_ADMIN_PASSWORD` | strong, ≥ 12 characters — stored in your password manager |
   | `APP_URL` | the final deployment URL, e.g. `https://telcoqualify.vercel.app` (base for links in outgoing mail) |
   | `SMTP_DISABLED=1` | fastest start; **or** the full `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASSWORD` / `SMTP_FROM` set for a real relay |

   Leave `ALLOW_DEMO_DATA` **unset** (that is the default and the correct
   production posture).

   CLI alternative: `npx vercel link` in the repo, then
   `npx vercel env add NAME production` per variable.

### Step 4 — Add the GitHub Actions secrets

From the repository root (values are read from stdin so they never land in
shell history):

```bash
gh secret set VERCEL_TOKEN            # paste the token from Step 1
gh secret set VERCEL_ORG_ID           # optional but recommended — see below
gh secret set VERCEL_PROJECT_ID       # optional but recommended — see below
```

`VERCEL_ORG_ID` / `VERCEL_PROJECT_ID` come from the project link created by
`npx vercel link` (they are the `orgId` / `projectId` fields in
`.vercel/project.json`, which is gitignored). With all three set, the
workflow uses the deterministic pull → build → prebuilt-deploy path.

Verify with `gh secret list` (names only — values are write-only).

---

## 3. Deploy and verify

1. **Trigger:** push to `main` (any merge does it), or run the
   **Deploy to Vercel** workflow manually (Actions → Deploy to Vercel → Run
   workflow).
2. **Watch it:** `gh run watch` (or the Actions tab). A run that prints
   *"VERCEL_TOKEN repository secret is not set — skipping Vercel deployment"*
   means Step 4 is incomplete — that notice is the workflow's designed
   no-op, not a failure.
3. **Verify the site:**
   - `https://<your-project>.vercel.app/api/health/liveness` → `200`
   - open the app → sign in with `BOOTSTRAP_ADMIN_EMAIL` /
     `BOOTSTRAP_ADMIN_PASSWORD` → the header shows the **ROOT** role badge
   - create a customer + case through the wizard end-to-end (the same
     journey the E2E suite runs in CI on every push)
4. **Store the ROOT password** in your password manager. The account is
   created on the first boot against the empty store; it is the only account
   that exists until you provision more (ROOT creates every other role from
   the admin panel).

---

## 4. Troubleshooting

| Symptom | Cause | Fix |
|---------|-------|-----|
| Workflow notice: *VERCEL_TOKEN … skipping Vercel deployment* | secret missing | Step 4 |
| Deployment build fails on `npm run build` | repo-local guard or compile error — read the job log | reproduce locally with `npm run build` |
| Site returns 500; log shows `SECURITY FAULT: … DATABASE_URL` | production started without a database | Step 2 + Step 3 (`DATABASE_URL`) |
| Log shows `SECURITY FAULT: JWT_SECRET …` | missing / < 32 chars in production | set a ≥ 32-char `JWT_SECRET` |
| Log shows `SECURITY FAULT: the user store is empty and BOOTSTRAP_ADMIN_EMAIL/…` | first boot without bootstrap credentials | set both `BOOTSTRAP_ADMIN_*` vars, redeploy |
| App starts but mail errors / refuses to start on SMTP | production requires a relay **or** explicit opt-out | set `SMTP_DISABLED=1`, or the full `SMTP_*` set |
| Login fails with correct password after deploy | `DATABASE_URL` points at a different/empty database | compare the connection string with the intended instance |
| Emails link to `http://localhost:3000` | `APP_URL` unset | set it to the deployment URL (Step 3) |
| Rate-limit/lockout state "resets" oddly under load | per-process in-memory limiter (documented Known Limitation) | acceptable for a single-instance evaluation; put an edge limiter in front before scaling |

## 5. Rollback

Vercel keeps every deployment: **Project → Deployments → ⋯ → Promote to
Production** restores a previous build instantly (database schema is
forward-migrated and idempotent, so rolling the *app* back to an older
release is safe against the current schema in the common case; for a
schema-changing rollback, restore the database from its provider's backup
too).
