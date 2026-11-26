# CI/CD Pipeline & Quality Gate Specification
## Automated DevSecOps, Continuous Integration & Deployment

---

### 1. Multi-Stage Pipeline Overview

Four GitHub Actions workflows run against the repository's GitHub default
branch **`main`**. (Correction from the original audit: the local working
copy had been left on a local-only `master` branch with no remote, but the
public repo's default branch is `main` — which the historical runs confirm.
`develop` never existed. GitHub's run history shows the CI Quality Gate
failed 3/3 times for a missing ESLint config, the Security pipeline passed
only because Trivy was non-gating, and the daily audit failed 25/25 days on
open CVEs. See `docs/audits/CI-CD-AUDIT.md` for the full record.)

```mermaid
graph LR
    Push[Push / PR to main] --> Lint[1. ESLint<br/>--max-warnings=0]
    Push --> Typecheck[2. tsc --noEmit]
    Push --> Tests[3. Tests<br/>custom harness + Vitest]
    Push --> SecScan[4. Gitleaks · CodeQL · Trivy]

    Lint --> Gate{Quality Gate Passed?}
    Typecheck --> Gate
    Tests --> Gate
    SecScan --> Gate

    Gate -- YES --> Build[5. Production Build]
    Gate -- NO --> Reject[Block Merge]

    Build --> Tag[Tag push v*] --> Release[6. Docker build + CycloneDX SBOM]
```

### 2. What Each Gate Actually Runs

| Gate | Workflow | Command | Fails on |
|------|----------|---------|----------|
| Typecheck | `ci.yml` | `npm run typecheck` | any TS error (incl. generated `.next/types`) |
| Lint | `ci.yml` | `npm run lint` (`eslint . --max-warnings=0`) | any error **or warning** |
| Tests | `ci.yml` | `npm run test` | custom harness failure (26 assertions) **or** Vitest failure (30 tests) |
| Build | `ci.yml` | `npm run build` | any build error |
| Secrets | `security.yml` | `gitleaks/gitleaks-action@v2` | any leaked credential |
| SAST | `security.yml` | `github/codeql-action` (javascript-typescript) | analysis errors; findings surface in the repo Security tab (upload does not block) |
| Dependencies | `security.yml` | `aquasecurity/trivy-action@v0.36.0` (pinned) | **CRITICAL/HIGH findings** (`exit-code: '1'`), SARIF still uploaded |
| Daily audit | `daily-security.yml` | `node scripts/audit-gate.mjs` (04:00 UTC) | new high/critical advisories not listed in `/.trivyignore` (accepted-risk aware) |
| Release | `release.yml` | Docker build (no push) + CycloneDX SBOM | build failure on `v*` tags |

No workflow step uses `continue-on-error` or `|| true`.

### 3. Pipeline Status & Known Gaps (tracked in `docs/audits/CI-CD-AUDIT.md`)

- **E2E stage — active in `ci.yml`.** Playwright runs Chromium against the
  application with an attached Mailpit service container for local SMTP
  verification.
- **Vercel CD — active in `deploy-vercel.yml`.** Deploys `main` to Vercel
  production when the `VERCEL_TOKEN` repository secret is configured (skips
  with a notice otherwise).
- **No container image scan.** Trivy runs a filesystem scan of the repo; the
  release workflow builds the Docker image but does not scan it before
  (not) publishing. Add `scan-type: image` when a registry push is
  introduced.
- **No Semgrep.** Only CodeQL performs SAST.
- **Docker build in CI — closed 2026-10-23.** `ci.yml` now has a dedicated
  `Docker Image Build` job (build, no push, no secrets) that verifies the
  Dockerfile on every push. This was added after the first release build
  failed on a builder-stage `NODE_ENV` defect that no other gate could catch
  (`docs/audits/FINAL-REMEDIATION-REPORT.md` §7.1). **Image *scanning*** is
  still only partial: Trivy scans the filesystem/lockfile, not the built image.
