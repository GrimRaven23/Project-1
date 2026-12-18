# Database Architecture & Schema Specification
## TelcoQualify Enterprise Data Model

---

### 0. IMPLEMENTED STORAGE (as of v1.1.0) — read this first

The system runs on **real SQL persistence** (see
`src/core/storage/connection.ts`, `migrations.ts`, `database.ts`).

| Aspect | Implementation |
|---|---|
| Driver (staging/production) | PostgreSQL via `pg`, `DATABASE_URL` required |
| Driver (local development) | Embedded PGlite (real Postgres engine), file-backed at `.data/pglite`, no infrastructure needed |
| Production guard | Startup **fails fast** if `DATABASE_URL` is missing |
| Migrations | Ordered, tracked in `schema_migrations`; idempotent DDL |
| Tables actually created | `users`, `customers`, `contacts`, `sites`, `cases`, `audit_log`, `schema_migrations` |
| Optimistic concurrency | `cases.version` checked inside a real transaction (`BEGIN/COMMIT/ROLLBACK`) |

**Provisioning a database by hand:** the exact DDL for every migration lives
in [`sql/`](../../sql/) at the repository root (`001_core_schema.sql`,
`002_rename_super_admin_to_root.sql`). Those files are generated from
`migrations.ts` (`node scripts/gen-sql.mjs`) and kept in step by
`src/core/storage/sql-files.test.ts` — see [`sql/README.md`](../../sql/README.md)
for how to apply them.

**Enforced by the database itself (not only by application code):**

- `customers.siren_or_vat` **UNIQUE** → duplicate-customer detection survives restarts
- `cases.case_number` **UNIQUE**
- `cases.customer_id` **REFERENCES customers(id)** → no orphan cases
- `sites`/`contacts` **CASCADE** delete from their customer
- **CHECK** constraints: `floors_count >= 0`, `area_square_meters >= 0`,
  `total_staff_count >= 0`, `completeness_percentage BETWEEN 0 AND 100`,
  `version >= 0`, `industry_segment` in its allowed set
- `audit_log` is **append-only**: `UPDATE`/`DELETE` are neutered by SQL rules,
  so audit history cannot be rewritten by any code path (verified by
  `persistence.test.ts`)

**Domain-note:** the embedded telecom sub-structures on a case
(`questionnaire`, `existingAssets`, `expertRequests`, `bomItems`, `offers`,
`documents`, `sites` snapshot) are stored as **JSONB**, preserving the domain
model exactly while identity, constraints and versioning stay relational.

> The remainder of this document is the **target data model specification**
> (multi-tenant `TENANT`, normalized `EXPERT_RESPONSE`, `CATALOG_*` tables).
> Those entities are **not yet implemented as tables**; catalog data is not yet
> persisted. Do not treat the sections below as a description of live schema.

---

### 1. Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
    TENANT ||--o{ USER : contains
    TENANT ||--o{ CUSTOMER : owns
    
    CUSTOMER ||--o{ CONTACT : has
    CUSTOMER ||--o{ SITE : operates
    CUSTOMER ||--o{ EXISTING_ASSET : owns
    CUSTOMER ||--o{ SOLUTION_CASE : requests
    
    SOLUTION_CASE ||--o{ QUESTIONNAIRE_RESPONSE : contains
    SOLUTION_CASE ||--o{ QUALIFICATION_RESULT : produces
    SOLUTION_CASE ||--o{ EXPERT_REQUEST : escalates
    SOLUTION_CASE ||--o{ BOM_ITEM : generates
    SOLUTION_CASE ||--o{ OFFER_DRAFT : generates
    SOLUTION_CASE ||--o{ CASE_DOCUMENT : attaches
    SOLUTION_CASE ||--o{ AUDIT_LOG : tracks
    
    EXPERT_REQUEST ||--o{ EXPERT_RESPONSE : receives
    
    CATALOG_PRODUCT ||--o{ CATALOG_VARIANT : has
    CATALOG_PRODUCT ||--o{ COMPATIBILITY_RULE : governs
    CATALOG_PRODUCT ||--o{ BOM_ITEM : references
```

---

### 2. Core Entities & Table Definitions

#### A. `Customer`
- `id` (UUID, Primary Key)
- `companyName` (VARCHAR 255, Indexed)
- `sirenOrVat` (VARCHAR 64, Unique)
- `industrySegment` (ENUM: `SMB`, `PME`, `PMI`, `ENTERPRISE`, `PUBLIC_SECTOR`)
- `accountManagerId` (UUID -> User)
- `createdAt`, `updatedAt`

#### B. `Site`
- `id` (UUID, PK)
- `customerId` (UUID -> Customer)
- `siteName` (VARCHAR 128)
- `addressLine1`, `postalCode`, `city`, `country`
- `buildingType` (ENUM: `OFFICE_HQ`, `BRANCH_OFFICE`, `WAREHOUSE`, `RETAIL_STORE`)
- `floorsCount`, `areaSquareMeters`
- `totalStaffCount`

#### C. `ExistingAsset` (Customer Baseline)
- `id` (UUID, PK)
- `customerId` (UUID -> Customer)
- `siteId` (UUID -> Site)
- `category` (ENUM: `FIREWALL`, `ROUTER`, `SWITCH`, `PBX`, `SIP_TRUNK`, `WIFI_AP`, `INTERNET_LINK`)
- `manufacturer`, `model`, `serialNumber`
- `installDate`, `warrantyExpiryDate`
- `licenseStatus` (ENUM: `ACTIVE`, `EXPIRING_SOON`, `EXPIRED`, `UNLICENSED`)
- `currentCapacityOrBandwidth` (VARCHAR 64)

#### D. `SolutionCase`
- `id` (UUID, PK)
- `caseNumber` (VARCHAR 32, Unique, e.g. `CASE-2026-0042`)
- `customerId` (UUID -> Customer)
- `assignedCommercialId` (UUID -> User)
- `lifecycleState` (ENUM: `DRAFT`, `INTAKE_IN_PROGRESS`, `INFORMATION_REQUIRED`, `QUALIFICATION_IN_PROGRESS`, `EXPERT_REVIEW_REQUIRED`, `QUALIFICATION_COMPLETE`, `SOLUTION_READY`, `OFFER_PREPARATION`, `APPROVED`, `WON`, `LOST`)
- `priority` (ENUM: `LOW`, `NORMAL`, `HIGH`, `URGENT`)
- `classification` (ENUM: `INTERNAL`, `CUSTOMER_CONFIDENTIAL`, `RESTRICTED`)
- `version` (INT, Optimistic Concurrency Control)
- `createdAt`, `updatedAt`

#### E. `ExpertRequest` & `ExpertResponse`
- `id` (UUID, PK)
- `caseId` (UUID -> SolutionCase)
- `domain` (ENUM: `TELEPHONY`, `NETWORK_SDWAN`, `CYBERSECURITY_FIREWALL`, `SOLUTIONS_ARCHITECT`)
- `status` (ENUM: `OPEN`, `ASSIGNED`, `IN_PROGRESS`, `CLARIFICATION_REQUESTED`, `COMPLETED`, `REJECTED`)
- `priority` (ENUM: `NORMAL`, `HIGH`, `URGENT`)
- `assignedExpertId` (UUID -> User, Nullable)
- `questionText` (TEXT)
- `clientSafeRecommendation` (TEXT)
- `internalNotes` (TEXT, `SECURITY_SENSITIVE`)
- `suggestedBomItemsJson` (JSONB)

#### F. `AuditLog` (Immutable)
- `id` (UUID, PK)
- `caseId` (UUID, Nullable, Indexed)
- `actorId` (UUID -> User)
- `actorName` (VARCHAR 128)
- `actorRole` (VARCHAR 64)
- `action` (VARCHAR 64, e.g. `CASE_STATE_CHANGED`, `EXPERT_REVIEW_SUBMITTED`, `DOCUMENT_UPLOADED`)
- `resource` (VARCHAR 64)
- `resourceId` (VARCHAR 64)
- `previousStateJson` (JSONB, Nullable)
- `newStateJson` (JSONB, Nullable)
- `ipAddress` (VARCHAR 45)
- `correlationId` (UUID)
- `createdAt` (TIMESTAMP WITH TIME ZONE, Immutable)
