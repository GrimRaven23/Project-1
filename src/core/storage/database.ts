/**
 * Central Data Repository — SQL-backed (PostgreSQL or embedded PGlite).
 *
 * Every method is async and goes through src/core/storage/connection.ts.
 * Relational columns carry identity, constraints and versioning; embedded
 * telecom sub-structures (questionnaire, assets, expert requests, BOM, offers,
 * documents) are stored as JSONB snapshots preserving the domain model.
 *
 * Replaces the former in-memory Map store, which lost all data on restart.
 */

import {
  Customer,
  SolutionCase,
  User,
  Site,
  Contact,
  DynamicQuestionnaireAnswer,
  ExistingAsset,
  ExpertRequest,
  BomItem,
  OfferDraft,
  CaseDocument,
  QualificationResult,
  TelecomDomain,
} from "../domain/types";
import { SEED_CUSTOMERS, SEED_CASES, SEED_USERS } from "./seed-data";
import { AuditService } from "../audit/audit-logger";
import { query, withTransaction } from "./connection";
import { computeCaseCompleteness } from "../case/completeness";
import bcrypt from "bcryptjs";

/**
 * Whether the fictional demo fixtures (seed-data.ts: @example.test personas,
 * "(Demo)" customers and their cases) may be loaded into an empty store.
 *
 * OFF by default in EVERY environment: a fresh install starts with exactly ONE
 * account — the founding ROOT administrator — and no records at all
 * ("quick-start production"). Set ALLOW_DEMO_DATA=true to opt in locally.
 *
 * Pure function of the environment so the policy is unit-testable.
 */
export function shouldSeedDemoData(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.ALLOW_DEMO_DATA === "true";
}

// ---------------------------------------------------------------------------
// Bootstrap administrator — the founding (FIRST) account of every store.
//
// This is a REAL account, not a demo fixture: it is what an operator signs in
// with to create every other account and assign roles (RBAC). Policy lives in
// resolveBootstrapCredentials() so it is unit-testable without a database:
//
//   - production: created ONLY from BOOTSTRAP_ADMIN_EMAIL /
//     BOOTSTRAP_ADMIN_PASSWORD, and ONLY while the user store is empty.
//     Missing variables on an empty store fail loud (SECURITY FAULT) — a
//     production instance nobody can sign in to must not start silently.
//   - development/test: a stable local admin (admin@telcoqualify.local) is
//     ensured idempotently so the workspace always has a non-demo account to
//     manage RBAC with. Both values are overridable via the same variables.
//
// ensureBootstrapAdmin() runs BEFORE demo seeding, so on a fresh store the
// bootstrap administrator is literally the first row in `users`.
// ---------------------------------------------------------------------------

export const DEV_BOOTSTRAP_ADMIN_EMAIL = "admin@telcoqualify.local";
/** Documented development default (README §Credentials); production requires the env var. */
export const DEV_BOOTSTRAP_ADMIN_PASSWORD = "TelecomDemo2026!";
const BOOTSTRAP_ADMIN_ID = "USR-ADMIN-001";
const BOOTSTRAP_ADMIN_DEPARTMENT = "IT Operations & Security";

/**
 * Pure bootstrap policy (no I/O): decides which credentials to provision, or
 * null when there is nothing to do. Throws in production when the store is
 * empty and no credentials were supplied (fail-loud — see block comment).
 */
export function resolveBootstrapCredentials(
  env: NodeJS.ProcessEnv,
  userCount: number
): { email: string; password: string } | null {
  const configuredEmail = env.BOOTSTRAP_ADMIN_EMAIL?.trim();
  const configuredPassword = env.BOOTSTRAP_ADMIN_PASSWORD;

  if (env.NODE_ENV === "production") {
    if (userCount > 0) return null; // already provisioned (bootstrap or migration)
    if (!configuredEmail || !configuredPassword) {
      throw new Error(
        "SECURITY FAULT: the user store is empty and BOOTSTRAP_ADMIN_EMAIL/BOOTSTRAP_ADMIN_PASSWORD are not set. " +
          "A production deployment must provision its first administrator explicitly before serving traffic."
      );
    }
    return { email: configuredEmail, password: configuredPassword };
  }

  return {
    email: configuredEmail || DEV_BOOTSTRAP_ADMIN_EMAIL,
    password: configuredPassword || DEV_BOOTSTRAP_ADMIN_PASSWORD,
  };
}

/**
 * One-shot boot flags live on globalThis, NOT in module scope: Next.js dev
 * compiles each route as its own bundle with its own module instance, so a
 * module-level `let` resets per route — which made ensureSeeded() re-run the
 * demo purge on every route's first request, deleting journey personas
 * mid-session ("Session refers to an account that no longer exists"). The DB
 * singleton in connection.ts follows the same rule for the same reason. In a
 * production build everything is one bundle, but globalThis is correct there
 * too (one flag per process/worker).
 */
const bootFlags = globalThis as unknown as {
  __telcoBootstrapChecked?: boolean;
  __telcoSeedChecked?: boolean;
};

/** Creates the founding administrator when it does not exist yet (idempotent). */
async function ensureBootstrapAdmin(): Promise<void> {
  if (bootFlags.__telcoBootstrapChecked) return;

  const { rows } = await query("SELECT COUNT(*)::int AS n FROM users");
  const credentials = resolveBootstrapCredentials(process.env, rows[0].n);
  if (!credentials) {
    bootFlags.__telcoBootstrapChecked = true;
    return;
  }

  const email = credentials.email.trim().toLowerCase();
  const existing = await query("SELECT id FROM users WHERE email = $1", [email]);
  if (existing.rows.length > 0) {
    bootFlags.__telcoBootstrapChecked = true;
    return;
  }

  await query(
    `INSERT INTO users (id, email, name, role, department, avatar_url, password_hash, is_active)
     VALUES ($1,$2,$3,'ROOT',$4,NULL,$5,TRUE)
     ON CONFLICT (id) DO NOTHING`,
    [
      BOOTSTRAP_ADMIN_ID,
      email,
      "Root Administrator",
      BOOTSTRAP_ADMIN_DEPARTMENT,
      bcrypt.hashSync(credentials.password, 10),
    ]
  );
  console.log(`[TelcoQualify] Bootstrap administrator created: ${email}`);

  await AuditService.logEvent({
    actorId: BOOTSTRAP_ADMIN_ID,
    actorName: "Root Administrator",
    actorRole: "ROOT",
    action: "BOOTSTRAP_ADMIN_CREATED",
    resource: "User",
    resourceId: BOOTSTRAP_ADMIN_ID,
    newState: { email, role: "ROOT" },
  });

  // Only mark complete on success: a fail-loud production boot (throw above)
  // must keep failing on every request until the operator provisions access.
  bootFlags.__telcoBootstrapChecked = true;
}

/**
 * Seeds the store on first use: bootstrap administrator first (every
 * environment), then — ONLY when ALLOW_DEMO_DATA=true — the fictional demo
 * fixtures (gated per table so re-runs stay idempotent).
 *
 * When the flag is off (the default everywhere) any demo fixture left over
 * from an earlier opt-in run is purged instead, so the store always matches
 * the active policy: real accounts only, founded by the ROOT administrator.
 */
async function ensureSeeded(): Promise<void> {
  await ensureBootstrapAdmin();

  if (bootFlags.__telcoSeedChecked) return;
  bootFlags.__telcoSeedChecked = true;

  if (!shouldSeedDemoData()) {
    await purgeDemoFixtures();
    return;
  }

  // Demo fixtures are recognised by their @example.test identity — the gate
  // must NOT count the bootstrap administrator above.
  const demoUsers = await query(
    "SELECT COUNT(*)::int AS n FROM users WHERE email LIKE '%@example.test'"
  );
  if (demoUsers.rows[0].n === 0) {
    console.log("[TelcoQualify] No demo fixtures found — seeding development personas.");
    for (const u of SEED_USERS) {
      await query(
        `INSERT INTO users (id, email, name, role, department, avatar_url, password_hash, is_active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,COALESCE($8,TRUE))
         ON CONFLICT (id) DO NOTHING`,
        [u.id, u.email.toLowerCase(), u.name, u.role, u.department, u.avatarUrl ?? null, u.passwordHash ?? null, u.isActive ?? true]
      );
    }
  }

  const existingCustomers = await query("SELECT COUNT(*)::int AS n FROM customers");
  if (existingCustomers.rows[0].n === 0) {
    for (const c of SEED_CUSTOMERS) {
      await query(
        `INSERT INTO customers (id, company_name, siren_or_vat, industry_segment, account_manager_id,
                                account_manager_name, primary_contact, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9)
         ON CONFLICT (id) DO NOTHING`,
        [c.id, c.companyName, c.sirenOrVat, c.industrySegment, c.accountManagerId, c.accountManagerName, JSON.stringify(c.primaryContact), c.createdAt, c.updatedAt]
      );
    }
  }

  const existingCases = await query("SELECT COUNT(*)::int AS n FROM cases");
  if (existingCases.rows[0].n === 0) {
    for (const sc of SEED_CASES) {
      await query(
        `INSERT INTO cases (id, case_number, customer_id, title, assigned_commercial_id, assigned_commercial_name,
                            participating_expert_domains, lifecycle_state, priority, classification, version,
                            completeness_percentage, sites, existing_assets, questionnaire, qualification_result,
                            expert_requests, bom_items, offers, documents, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,$12,$13::jsonb,$14::jsonb,$15::jsonb,$16::jsonb,$17::jsonb,$18::jsonb,$19::jsonb,$20::jsonb,$21,$22)
         ON CONFLICT (id) DO NOTHING`,
        [
          sc.id, sc.caseNumber, sc.customerId, sc.title, sc.assignedCommercialId, sc.assignedCommercialName,
          JSON.stringify(sc.participatingExpertDomains), sc.lifecycleState, sc.priority, sc.classification, sc.version ?? 0,
          computeCaseCompleteness(sc).percentage, JSON.stringify(sc.sites ?? []), JSON.stringify(sc.existingAssets ?? []),
          sc.questionnaire ? JSON.stringify(sc.questionnaire) : null, sc.qualificationResult ? JSON.stringify(sc.qualificationResult) : null,
          JSON.stringify(sc.expertRequests ?? []), JSON.stringify(sc.bomItems ?? []), JSON.stringify(sc.offers ?? []),
          JSON.stringify(sc.documents ?? []), sc.createdAt, sc.updatedAt,
        ]
      );
    }
  }
}

/**
 * Removes demo fixtures left behind by an earlier ALLOW_DEMO_DATA=true run so
 * a non-opted-in store contains only real accounts and real records.
 *
 * Idempotent and cheap (counts first, deletes only when something matches).
 * FK order matters:
 *   1. demo cases go first (cases.customer_id → customers, no cascade),
 *   2. then demo customers (sites/contacts cascade with them),
 *   3. remaining references to demo personas are re-pointed at the founding
 *      ROOT account — both columns are NOT NULL, so repointing (not nulling)
 *      is required,
 *   4. personas last.
 * `audit_log` is append-only by design and is intentionally never touched —
 * historical demo activity stays as an immutable record.
 *
 * Exported for direct testing (purge-demo.test.ts); application code reaches
 * it only through ensureSeeded().
 */
export async function purgeDemoFixtures(): Promise<void> {
  const { rows: demoCustomerRows } = await query(
    "SELECT COUNT(*)::int AS n FROM customers WHERE company_name LIKE '%(Demo)'"
  );
  const { rows: demoUserRows } = await query(
    "SELECT COUNT(*)::int AS n FROM users WHERE email LIKE '%@example.test'"
  );
  const demoCustomers = demoCustomerRows[0].n as number;
  const demoUsers = demoUserRows[0].n as number;
  if (demoCustomers === 0 && demoUsers === 0) return;

  console.log(
    `[TelcoQualify] ALLOW_DEMO_DATA is off — purging demo fixtures (${demoCustomers} customers/cases, ${demoUsers} personas).`
  );
  await query(
    "DELETE FROM cases WHERE customer_id IN (SELECT id FROM customers WHERE company_name LIKE '%(Demo)')"
  );
  await query("DELETE FROM customers WHERE company_name LIKE '%(Demo)'");
  await query(
    `UPDATE customers SET account_manager_id = $1, account_manager_name = 'Root Administrator'
     WHERE account_manager_id IN (SELECT id FROM users WHERE email LIKE '%@example.test')`,
    [BOOTSTRAP_ADMIN_ID]
  );
  await query(
    `UPDATE cases SET assigned_commercial_id = $1, assigned_commercial_name = 'Root Administrator'
     WHERE assigned_commercial_id IN (SELECT id FROM users WHERE email LIKE '%@example.test')`,
    [BOOTSTRAP_ADMIN_ID]
  );
  await query("DELETE FROM users WHERE email LIKE '%@example.test'");
}

function rowToUser(r: Record<string, any>): User {
  // Legacy-store normalization: rows written before migration 002 still carry
  // the old SUPER_ADMIN token / "Super Administrator" label. Reading them as
  // ROOT keeps every consumer (RBAC, UI, guards) correct even before the
  // migration has been applied to a long-lived store. Migration 002 rewrites
  // the rows durably at the next startup.
  const rawRole = r.role === "SUPER_ADMIN" ? "ROOT" : r.role;
  return {
    id: r.id,
    name: r.name === "Super Administrator" ? "Root Administrator" : r.name,
    email: r.email,
    role: rawRole,
    department: r.department,
    avatarUrl: r.avatar_url ?? undefined,
    passwordHash: r.password_hash ?? undefined,
    isActive: r.is_active,
  };
}

function rowToCustomer(r: Record<string, any>): Customer {
  return {
    id: r.id,
    companyName: r.company_name,
    sirenOrVat: r.siren_or_vat,
    industrySegment: r.industry_segment,
    accountManagerId: r.account_manager_id,
    accountManagerName: r.account_manager_name,
    primaryContact: r.primary_contact,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function rowToCase(r: Record<string, any>): SolutionCase {
  return {
    id: r.id,
    caseNumber: r.case_number,
    customerId: r.customer_id,
    customer: r.customer_json ? rowToCustomer(r.customer_json) : undefined,
    title: r.title,
    assignedCommercialId: r.assigned_commercial_id,
    assignedCommercialName: r.assigned_commercial_name,
    participatingExpertDomains: r.participating_expert_domains ?? [],
    lifecycleState: r.lifecycle_state,
    priority: r.priority,
    classification: r.classification,
    version: r.version,
    completenessPercentage: r.completeness_percentage,
    sites: r.sites ?? [],
    existingAssets: r.existing_assets ?? [],
    questionnaire: r.questionnaire as DynamicQuestionnaireAnswer,
    qualificationResult: (r.qualification_result ?? undefined) as QualificationResult | undefined,
    expertRequests: r.expert_requests ?? [],
    bomItems: r.bom_items ?? [],
    offers: r.offers ?? [],
    documents: r.documents ?? [],
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function rowToSite(r: Record<string, any>): Site {
  return {
    id: r.id,
    customerId: r.customer_id,
    siteName: r.site_name,
    address: r.address,
    postalCode: r.postal_code,
    city: r.city,
    country: r.country,
    buildingType: r.building_type,
    floorsCount: r.floors_count,
    areaSquareMeters: r.area_square_meters,
    totalStaffCount: r.total_staff_count,
    areas: r.areas,
  };
}

function rowToContact(r: Record<string, any>): Contact {
  return {
    id: r.id,
    customerId: r.customer_id,
    name: r.name,
    email: r.email,
    phone: r.phone,
    position: r.position,
    isPrimary: r.is_primary,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

const CASE_COLUMNS = `
  c.id, c.case_number, c.customer_id, c.title, c.assigned_commercial_id, c.assigned_commercial_name,
  c.participating_expert_domains, c.lifecycle_state, c.priority, c.classification, c.version,
  c.completeness_percentage, c.sites, c.existing_assets, c.questionnaire, c.qualification_result,
  c.expert_requests, c.bom_items, c.offers, c.documents, c.created_at, c.updated_at,
  to_json(cu.*) AS customer_json
`;

export class DatabaseRepository {
  // ---------------------------------------------------------------- users
  static async getUsers(): Promise<User[]> {
    await ensureSeeded();
    const { rows } = await query("SELECT * FROM users ORDER BY name");
    return rows.map(rowToUser);
  }

  static async getUserById(id: string): Promise<User | undefined> {
    await ensureSeeded();
    const { rows } = await query("SELECT * FROM users WHERE id = $1", [id]);
    return rows[0] ? rowToUser(rows[0]) : undefined;
  }

  /** Exact-match login lookup on the normalized (lowercased) email. */
  static async getUserByEmail(email: string): Promise<User | undefined> {
    await ensureSeeded();
    const { rows } = await query("SELECT * FROM users WHERE email = $1", [email.trim().toLowerCase()]);
    return rows[0] ? rowToUser(rows[0]) : undefined;
  }

  static async saveUser(user: User): Promise<User> {
    await ensureSeeded();
    await query(
      `INSERT INTO users (id, email, name, role, department, avatar_url, password_hash, is_active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,COALESCE($8,TRUE))
       ON CONFLICT (id) DO UPDATE SET
         email = EXCLUDED.email, name = EXCLUDED.name, role = EXCLUDED.role,
         department = EXCLUDED.department, avatar_url = EXCLUDED.avatar_url,
         password_hash = EXCLUDED.password_hash, is_active = EXCLUDED.is_active`,
      [user.id, user.email.toLowerCase(), user.name, user.role, user.department, user.avatarUrl ?? null, user.passwordHash ?? null, user.isActive ?? true]
    );
    return user;
  }

  // ----------------------------------------------------------- customers
  static async getCustomers(search?: string): Promise<Customer[]> {
    await ensureSeeded();
    if (search) {
      const q = `%${search.toLowerCase()}%`;
      const { rows } = await query(
        `SELECT * FROM customers
         WHERE LOWER(company_name) LIKE $1 OR LOWER(siren_or_vat) LIKE $1 OR LOWER(primary_contact->>'name') LIKE $1
         ORDER BY company_name`,
        [q]
      );
      return rows.map(rowToCustomer);
    }
    const { rows } = await query("SELECT * FROM customers ORDER BY company_name");
    return rows.map(rowToCustomer);
  }

  static async getCustomerById(id: string): Promise<Customer | undefined> {
    await ensureSeeded();
    const { rows } = await query("SELECT * FROM customers WHERE id = $1", [id]);
    return rows[0] ? rowToCustomer(rows[0]) : undefined;
  }

  static async saveCustomer(customer: Customer): Promise<Customer> {
    await ensureSeeded();
    await query(
      `INSERT INTO customers (id, company_name, siren_or_vat, industry_segment, account_manager_id,
                              account_manager_name, primary_contact, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9)
       ON CONFLICT (id) DO UPDATE SET
         company_name = EXCLUDED.company_name, siren_or_vat = EXCLUDED.siren_or_vat,
         industry_segment = EXCLUDED.industry_segment, account_manager_id = EXCLUDED.account_manager_id,
         account_manager_name = EXCLUDED.account_manager_name, primary_contact = EXCLUDED.primary_contact,
         updated_at = EXCLUDED.updated_at`,
      [customer.id, customer.companyName, customer.sirenOrVat, customer.industrySegment, customer.accountManagerId, customer.accountManagerName, JSON.stringify(customer.primaryContact), customer.createdAt, customer.updatedAt]
    );
    return customer;
  }

  // ----------------------------------------------------------- contacts
  static async getContactsByCustomerId(customerId: string): Promise<Contact[]> {
    await ensureSeeded();
    const { rows } = await query(
      "SELECT * FROM contacts WHERE customer_id = $1 ORDER BY is_primary DESC, name",
      [customerId]
    );
    return rows.map(rowToContact);
  }

  static async getContactById(id: string): Promise<Contact | undefined> {
    await ensureSeeded();
    const { rows } = await query("SELECT * FROM contacts WHERE id = $1", [id]);
    return rows[0] ? rowToContact(rows[0]) : undefined;
  }

  static async saveContact(contact: Contact): Promise<Contact> {
    await ensureSeeded();
    await query(
      `INSERT INTO contacts (id, customer_id, name, email, phone, position, is_primary, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name, email = EXCLUDED.email, phone = EXCLUDED.phone,
         position = EXCLUDED.position, is_primary = EXCLUDED.is_primary, updated_at = EXCLUDED.updated_at`,
      [contact.id, contact.customerId, contact.name, contact.email, contact.phone, contact.position, contact.isPrimary, contact.createdAt, contact.updatedAt]
    );
    return contact;
  }

  static async deleteContact(id: string): Promise<boolean> {
    await ensureSeeded();
    const { rows } = await query("DELETE FROM contacts WHERE id = $1 RETURNING id", [id]);
    return rows.length > 0;
  }

  // -------------------------------------------------------------- sites
  static async getSitesByCustomerId(customerId: string): Promise<Site[]> {
    await ensureSeeded();
    const { rows } = await query("SELECT * FROM sites WHERE customer_id = $1 ORDER BY site_name", [customerId]);
    return rows.map(rowToSite);
  }

  static async getSiteById(id: string): Promise<Site | undefined> {
    await ensureSeeded();
    const { rows } = await query("SELECT * FROM sites WHERE id = $1", [id]);
    return rows[0] ? rowToSite(rows[0]) : undefined;
  }

  static async saveSite(site: Site): Promise<Site> {
    await ensureSeeded();
    await query(
      `INSERT INTO sites (id, customer_id, site_name, address, postal_code, city, country, building_type,
                          floors_count, area_square_meters, total_staff_count, areas)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb)
       ON CONFLICT (id) DO UPDATE SET
         site_name = EXCLUDED.site_name, address = EXCLUDED.address, postal_code = EXCLUDED.postal_code,
         city = EXCLUDED.city, country = EXCLUDED.country, building_type = EXCLUDED.building_type,
         floors_count = EXCLUDED.floors_count, area_square_meters = EXCLUDED.area_square_meters,
         total_staff_count = EXCLUDED.total_staff_count, areas = EXCLUDED.areas`,
      [site.id, site.customerId, site.siteName, site.address, site.postalCode, site.city, site.country, site.buildingType, site.floorsCount, site.areaSquareMeters, site.totalStaffCount, JSON.stringify(site.areas)]
    );
    return site;
  }

  static async deleteSite(id: string): Promise<boolean> {
    await ensureSeeded();
    const { rows } = await query("DELETE FROM sites WHERE id = $1 RETURNING id", [id]);
    return rows.length > 0;
  }

  // -------------------------------------------------------------- cases
  static async getCases(filters?: { customerId?: string; state?: string; search?: string }): Promise<SolutionCase[]> {
    await ensureSeeded();
    const where: string[] = [];
    const params: unknown[] = [];
    if (filters?.customerId) {
      params.push(filters.customerId);
      where.push(`c.customer_id = $${params.length}`);
    }
    if (filters?.state) {
      params.push(filters.state);
      where.push(`c.lifecycle_state = $${params.length}`);
    }
    if (filters?.search) {
      params.push(`%${filters.search.toLowerCase()}%`);
      const n = params.length;
      where.push(`(LOWER(c.case_number) LIKE $${n} OR LOWER(c.title) LIKE $${n} OR LOWER(cu.company_name) LIKE $${n})`);
    }
    const sql =
      `SELECT ${CASE_COLUMNS} FROM cases c JOIN customers cu ON cu.id = c.customer_id` +
      (where.length ? ` WHERE ${where.join(" AND ")}` : "") +
      ` ORDER BY c.updated_at DESC`;
    const { rows } = await query(sql, params);
    return rows.map(rowToCase);
  }

  static async getCaseById(id: string): Promise<SolutionCase | undefined> {
    await ensureSeeded();
    const { rows } = await query(
      `SELECT ${CASE_COLUMNS} FROM cases c JOIN customers cu ON cu.id = c.customer_id WHERE c.id = $1`,
      [id]
    );
    return rows[0] ? rowToCase(rows[0]) : undefined;
  }

  /**
   * Upserts a case with optimistic-concurrency protection:
   * the incoming `version` must not lag behind the stored one. Version bumps
   * and the audit write happen inside one transaction.
   */
  static async saveCase(solutionCase: SolutionCase, actorUser?: User): Promise<SolutionCase> {
    await ensureSeeded();
    return withTransaction(async (q) => {
      const { rows: existingRows } = await q("SELECT * FROM cases WHERE id = $1", [solutionCase.id]);
      const existing = existingRows[0];

      if (existing && solutionCase.version !== undefined && solutionCase.version < existing.version) {
        throw new Error(
          `Concurrency Conflict: Case ${solutionCase.caseNumber} was modified by another user. Please reload.`
        );
      }

      const newVersion = (existing?.version ?? 0) + 1;
      const updatedAt = new Date().toISOString();

      // completeness_percentage is a DERIVED field (finding F-UX-02: it used
      // to store a caller-supplied constant that nothing ever computed).
      // Recompute from the case's actual contents on every write so the
      // stored value can never drift, be faked, or be client-controlled.
      const completeness = computeCaseCompleteness(solutionCase);

      await q(
        `INSERT INTO cases (id, case_number, customer_id, title, assigned_commercial_id, assigned_commercial_name,
                            participating_expert_domains, lifecycle_state, priority, classification, version,
                            completeness_percentage, sites, existing_assets, questionnaire, qualification_result,
                            expert_requests, bom_items, offers, documents, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,$12,$13::jsonb,$14::jsonb,$15::jsonb,$16::jsonb,$17::jsonb,$18::jsonb,$19::jsonb,$20::jsonb,$21,$22)
         ON CONFLICT (id) DO UPDATE SET
           title = EXCLUDED.title, assigned_commercial_id = EXCLUDED.assigned_commercial_id,
           assigned_commercial_name = EXCLUDED.assigned_commercial_name,
           participating_expert_domains = EXCLUDED.participating_expert_domains,
           lifecycle_state = EXCLUDED.lifecycle_state, priority = EXCLUDED.priority,
           classification = EXCLUDED.classification, version = EXCLUDED.version,
           completeness_percentage = EXCLUDED.completeness_percentage, sites = EXCLUDED.sites,
           existing_assets = EXCLUDED.existing_assets, questionnaire = EXCLUDED.questionnaire,
           qualification_result = EXCLUDED.qualification_result, expert_requests = EXCLUDED.expert_requests,
           bom_items = EXCLUDED.bom_items, offers = EXCLUDED.offers, documents = EXCLUDED.documents,
           updated_at = EXCLUDED.updated_at`,
        [
          solutionCase.id, solutionCase.caseNumber, solutionCase.customerId, solutionCase.title,
          solutionCase.assignedCommercialId, solutionCase.assignedCommercialName,
          JSON.stringify(solutionCase.participatingExpertDomains ?? []), solutionCase.lifecycleState,
          solutionCase.priority, solutionCase.classification, newVersion, completeness.percentage,
          JSON.stringify(solutionCase.sites ?? []), JSON.stringify(solutionCase.existingAssets ?? []),
          solutionCase.questionnaire ? JSON.stringify(solutionCase.questionnaire) : null,
          solutionCase.qualificationResult ? JSON.stringify(solutionCase.qualificationResult) : null,
          JSON.stringify(solutionCase.expertRequests ?? []), JSON.stringify(solutionCase.bomItems ?? []),
          JSON.stringify(solutionCase.offers ?? []), JSON.stringify(solutionCase.documents ?? []),
          solutionCase.createdAt, updatedAt,
        ]
      );

      if (actorUser) {
        await AuditService.logEvent({
          caseId: solutionCase.id,
          caseNumber: solutionCase.caseNumber,
          actorId: actorUser.id,
          actorName: actorUser.name,
          actorRole: actorUser.role,
          action: existing ? "CASE_UPDATED" : "CASE_CREATED",
          resource: "SolutionCase",
          resourceId: solutionCase.id,
          previousState: existing ? { state: existing.lifecycle_state, version: existing.version } : undefined,
          newState: { state: solutionCase.lifecycleState, version: newVersion },
        });
      }

      const saved = await q(
        `SELECT ${CASE_COLUMNS} FROM cases c JOIN customers cu ON cu.id = c.customer_id WHERE c.id = $1`,
        [solutionCase.id]
      );
      return rowToCase(saved.rows[0]);
    });
  }

  // --------------------------------------------------- expert requests
  static async getAllExpertRequests(filters?: { domain?: string; status?: string }): Promise<ExpertRequest[]> {
    await ensureSeeded();
    const { rows } = await query("SELECT expert_requests FROM cases");
    let allRequests: ExpertRequest[] = [];
    for (const r of rows) {
      if (Array.isArray(r.expert_requests)) allRequests = allRequests.concat(r.expert_requests);
    }
    let filtered = allRequests;
    if (filters?.domain) filtered = filtered.filter((r) => r.domain === filters.domain);
    if (filters?.status) filtered = filtered.filter((r) => r.status === filters.status);
    return filtered.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }
}
