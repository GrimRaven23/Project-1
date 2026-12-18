# TelcoQualify Enterprise — Documentation Index

Every document in this tree, grouped by concern. Start here; the root
[README](../README.md) carries the quick-start, project tree and
documentation suite table.

## `architecture/` — system design & decisions

| Document | What it covers |
|----------|----------------|
| [ARCHITECTURE.md](architecture/ARCHITECTURE.md) | Component diagram, data flow, deployment architecture |
| [DECISIONS.md](architecture/DECISIONS.md) | Architecture Decision Records (ADRs) for key technical choices |

## `development/` — building & shipping

| Document | What it covers |
|----------|----------------|
| [DEVELOPMENT.md](development/DEVELOPMENT.md) | Developer onboarding, coding standards, local workflows |
| [CI-CD.md](development/CI-CD.md) | Pipeline architecture, quality gates, release flow |
| [VERSIONING.md](development/VERSIONING.md) | SemVer policy, release governance |
| [API.md](development/API.md) | REST & OpenAPI reference: endpoints, request/response schemas |
| [DEPLOYMENT.md](development/DEPLOYMENT.md) | Vercel + managed Postgres: token, database, env vars, verification, troubleshooting |

## `security/` — threat & access control

| Document | What it covers |
|----------|----------------|
| [SECURITY.md](security/SECURITY.md) | OWASP ASVS baseline, security controls, incident notes |
| [THREAT-MODEL.md](security/THREAT-MODEL.md) | STRIDE analysis, trust boundaries, mitigations |
| [RBAC.md](security/RBAC.md) | Complete role–permission matrix (incl. ROOT) |

## `data/` — persistence

| Document | What it covers |
|----------|----------------|
| [DATABASE.md](data/DATABASE.md) | Data model, entity relationships, indexing strategy, migration lifecycle |

Standalone DDL for provisioning a database by hand lives in the repository
root's [`sql/`](../sql/) folder — generated from `src/core/storage/migrations.ts`
and kept in sync by `src/core/storage/sql-files.test.ts`.

## `domain/` — business rules

| Document | What it covers |
|----------|----------------|
| [QUALIFICATION-ENGINE.md](domain/QUALIFICATION-ENGINE.md) | Deterministic rule engine: design, domain rules, escalation logic |

## `audits/` — inherited-state audit trail

Historical deliverables from the 2026-10 inherited-state audit and the
security overhaul (gap analyses, remediation logs, final reports). They
document the state **at the time of writing** and their content is kept
stable for traceability — only file-path references are updated when
documents move. See [audits/](audits/).
