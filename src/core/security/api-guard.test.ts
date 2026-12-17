import { describe, it, expect, beforeAll } from "vitest";
import { User, UserRole, SolutionCase } from "../domain/types";

// Must be set before the storage layer is first queried. An empty value means
// "in-memory PGlite", giving this file a virgin, auto-seeded database per run.
// Without this pin the suite read the SHARED .data/pglite — the running dev
// server's store — whose contents change with every e2e run (the journeys
// raise expert escalations on the seed customer's cases), which made the
// store-consulting assertions below pass or fail depending on history.
// It also avoids two processes ever holding the same PGlite directory.
process.env.TELCO_PG_DATA_DIR = "";
// The store-backed fixtures below reference a seeded persona as the customer's
// account manager (FK: customers.account_manager_id → users.id), so this file
// explicitly opts into the demo fixtures. The default-OFF policy itself is
// asserted in storage/bootstrap-admin.test.ts.
process.env.ALLOW_DEMO_DATA = "true";

const { ApiGuard } = await import("./api-guard");
const { RbacGuard, ROLE_PERMISSIONS } = await import("./rbac");
const { SEED_CASES, SEED_CUSTOMERS, SEED_USERS } = await import("../storage/seed-data");
const { DatabaseRepository } = await import("../storage/database");

/**
 * Tests for the record-level (IDOR) scoping helpers on ApiGuard.
 *
 * These are the checks that stop one commercial agent from reading another
 * agent's customer or case, and they are deliberately tested per-role because
 * the whole point of the RBAC matrix is that the answer differs by role.
 */

const user = (id: string, role: User["role"]): User => ({
  id,
  name: `Test ${id}`,
  email: `${id}@example.test`,
  role,
  department: "Test"
});

const agentA = user("USR-AGENT-A", "COMMERCIAL_AGENT");
const agentB = user("USR-AGENT-B", "COMMERCIAL_AGENT");
const manager = user("USR-MGR-TEST", "COMMERCIAL_MANAGER");
const securityExpert = user("USR-SEC-TEST", "SECURITY_EXPERT");
const networkExpert = user("USR-NET-TEST", "NETWORK_EXPERT");
const auditor = user("USR-AUD-TEST", "AUDITOR_COMPLIANCE");

const ownedByA = { id: "CUST-A", accountManagerId: "USR-AGENT-A" };
const ownedByB = { id: "CUST-B", accountManagerId: "USR-AGENT-B" };

describe("ApiGuard customer scoping (IDOR)", () => {
  it("lets an agent read their own account", async () => {
    expect(await ApiGuard.canAccessCustomer(agentA, ownedByA)).toBe(true);
  });

  it("blocks an agent from reading another agent's account", async () => {
    expect(await ApiGuard.canAccessCustomer(agentA, ownedByB)).toBe(false);
  });

  it("grants portfolio-wide roles access to any account", async () => {
    expect(await ApiGuard.canAccessCustomer(manager, ownedByB)).toBe(true);
    expect(await ApiGuard.canAccessCustomer(auditor, ownedByB)).toBe(true);
  });

  it("denies access when the customer record is missing", async () => {
    expect(await ApiGuard.canAccessCustomer(agentA, null)).toBe(false);
    expect(await ApiGuard.canAccessCustomer(agentA, undefined)).toBe(false);
  });

  it("grants a domain expert access to a customer behind their assigned case", async () => {
    const seedCase = SEED_CASES[0];
    const seedCustomer = SEED_CUSTOMERS.find((c) => c.id === seedCase.customerId);
    expect(seedCustomer).toBeDefined();

    // The expert holds no portfolio permission and is not the account
    // manager, so plain ownership would deny; they gain access only because
    // they are named as an assigned expert on one of the case's requests.
    const withExpert = {
      ...seedCase,
      expertRequests: [{ ...seedCase.expertRequests[0], assignedExpertUserId: "USR-NET-TEST" }]
    } as SolutionCase;

    // Sanity: the helper consults the real store, so we verify the negative
    // case first — without an assignment the expert is denied.
    expect(ApiGuard.canAccessCase(networkExpert, { ...seedCase, expertRequests: [] })).toBe(false);
    expect(ApiGuard.canAccessCase(networkExpert, withExpert)).toBe(true);

    // The customer-scoping fallback (no accessible case ⇒ ownership/portfolio
    // only) is pinned with a customer id that is NOT in the store, so this
    // assertion cannot drift with shared-database history. The positive
    // store-backed path (customer reachable BEHIND an accessible case) is
    // covered deterministically by the dedicated test below.
    expect(
      await ApiGuard.canAccessCustomer(networkExpert, {
        id: "CUST-NOT-IN-STORE",
        accountManagerId: "USR-SOMEONE-ELSE",
      })
    ).toBe(false);
  });

  it("carries the case grant through to the customer record (store-backed)", async () => {
    // canAccessCustomer consults the real store for cases behind the customer,
    // so this must be proven with a deterministic fixture (in-memory DB)
    // instead of whatever a dev/e2e run happened to leave in a shared database.
    const customer = await DatabaseRepository.saveCustomer({
      id: "CUST-IDOR-PROBE",
      companyName: "IDOR Probe (Demo)",
      sirenOrVat: "FR-IDOR-PROBE-001",
      industrySegment: "PME",
      accountManagerId: "USR-COMM-01",
      accountManagerName: "Commercial Agent (Demo)",
      primaryContact: {
        name: "Probe",
        email: "idor-probe@example.test",
        phone: "+33 1 00 00 00 00",
        position: "DSI",
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    // No case yet: only ownership or a portfolio permission can grant access.
    expect(await ApiGuard.canAccessCustomer(networkExpert, customer)).toBe(false);
    expect(await ApiGuard.canAccessCustomer(agentA, customer)).toBe(false);

    await DatabaseRepository.saveCase({
      id: "CASE-IDOR-PROBE",
      caseNumber: "CASE-IDOR-PROBE",
      customerId: customer.id,
      title: "IDOR probe",
      assignedCommercialId: "USR-COMM-01",
      assignedCommercialName: "Commercial Agent (Demo)",
      participatingExpertDomains: ["NETWORK_SDWAN"],
      lifecycleState: "DRAFT",
      priority: "NORMAL",
      classification: "INTERNAL",
      version: 0,
      completenessPercentage: 0,
      sites: [],
      existingAssets: [],
      questionnaire: {} as any,
      expertRequests: [
        {
          id: "EXP-IDOR-PROBE-1",
          caseId: "CASE-IDOR-PROBE",
          caseNumber: "CASE-IDOR-PROBE",
          customerName: customer.companyName,
          domain: "NETWORK_SDWAN",
          priority: "NORMAL",
          status: "OPEN",
          requestedByUserId: "USR-COMM-01",
          requestedByUserName: "Commercial Agent (Demo)",
          questionTitle: "Capacity review",
          questionDetail: "Deterministic IDOR fixture.",
          requestedDeadline: new Date().toISOString(),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
      bomItems: [],
      offers: [],
      documents: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    // The network specialist reaches the customer BEHIND the accessible case…
    expect(await ApiGuard.canAccessCustomer(networkExpert, customer)).toBe(true);
    // …but a commercial agent without ownership, and a specialist qualified
    // for a different domain, still get nothing.
    expect(await ApiGuard.canAccessCustomer(agentA, customer)).toBe(false);
    expect(await ApiGuard.canAccessCustomer(securityExpert, customer)).toBe(false);
  });

  it("grants a specialist access to an UNASSIGNED request in their qualified domain", () => {
    // Regression: /api/experts shows specialists every OPEN request in a
    // domain they are qualified in, before any assignment. Case access used to
    // require an existing assignment, so the queue offered requests the
    // specialist could never open or answer (dead-end triage).
    const seedCase = SEED_CASES[0];
    const unassignedNetwork = {
      ...seedCase,
      expertRequests: [
        {
          id: "EXP-REQ-UNASSIGNED-TEST",
          domain: "NETWORK_SDWAN",
          status: "OPEN",
          assignedExpertUserId: undefined,
        },
      ],
    } as unknown as SolutionCase;

    // A qualified NETWORK specialist can act on it…
    expect(ApiGuard.canAccessCase(networkExpert, unassignedNetwork)).toBe(true);

    // …but a specialist qualified for a different domain cannot.
    const unassignedFirewall = {
      ...seedCase,
      expertRequests: [
        {
          id: "EXP-REQ-UNASSIGNED-FW",
          domain: "CYBERSECURITY_FIREWALL",
          status: "OPEN",
          assignedExpertUserId: undefined,
        },
      ],
    } as unknown as SolutionCase;
    expect(ApiGuard.canAccessCase(networkExpert, unassignedFirewall)).toBe(false);

    // And a commercial agent still gains nothing from an unassigned request.
    expect(ApiGuard.canAccessCase(agentA, unassignedNetwork)).toBe(false);
  });
});

describe("ApiGuard case scoping (IDOR)", () => {
  const seedCase = SEED_CASES[0];

  it("blocks a commercial agent from a case owned by another commercial", () => {
    expect(seedCase.assignedCommercialId).toBeDefined();
    expect(ApiGuard.canAccessCase(agentB, { ...seedCase, assignedCommercialId: "USR-AGENT-A" })).toBe(
      false
    );
  });

  it("lets the assigned commercial read their own case", () => {
    const agentOwns = { ...seedCase, assignedCommercialId: "USR-AGENT-B" };
    expect(ApiGuard.canAccessCase(agentB, agentOwns)).toBe(true);
  });

  it("grants cases:view_all roles access to any case", () => {
    expect(ApiGuard.canAccessCase(manager, { ...seedCase, assignedCommercialId: "USR-AGENT-A" })).toBe(
      true
    );
    expect(ApiGuard.canAccessCase(auditor, { ...seedCase, assignedCommercialId: "USR-AGENT-A" })).toBe(
      true
    );
  });

  it("denies access when the case is missing", () => {
    expect(ApiGuard.canAccessCase(agentA, null)).toBe(false);
  });

  it("denies a commercial agent read access purely via an unrelated expert request", () => {
    // Commercial agents must not gain access to another agent's case just
    // because they can see expert requests in general.
    const foreign = {
      ...seedCase,
      assignedCommercialId: "USR-AGENT-A",
      expertRequests: [{ ...seedCase.expertRequests[0], assignedExpertUserId: "USR-AGENT-B" }]
    };
    // agentB is a COMMERCIAL_AGENT, not a specialist, so this must stay false.
    expect(ApiGuard.canAccessCase(agentB, foreign)).toBe(false);
  });
});

describe("RBAC portfolio-visibility permission", () => {
  it("is not granted to commercial agents (they are scoped to their own accounts)", () => {
    expect(RbacGuard.hasPermission("COMMERCIAL_AGENT", "customers:view_all")).toBe(false);
  });

  it("is granted to managers, admins, presales, operations and audit", () => {
    const roles: User["role"][] = [
      "ROOT",
      "PLATFORM_ADMIN",
      "COMMERCIAL_MANAGER",
      "PRESALES_ENGINEER",
      "OPERATIONS_PROVISIONING",
      "AUDITOR_COMPLIANCE"
    ];
    for (const role of roles) {
      expect(RbacGuard.hasPermission(role, "customers:view_all")).toBe(true);
    }
  });

  it("is not granted to domain specialists, who scope via case assignment", () => {
    const roles: User["role"][] = ["NETWORK_EXPERT", "TELEPHONY_EXPERT", "SECURITY_EXPERT"];
    for (const role of roles) {
      expect(RbacGuard.hasPermission(role, "customers:view_all")).toBe(false);
    }
  });

  it("every role that has customers:view_all also has customers:view", () => {
    const allRoles = Object.keys(ROLE_PERMISSIONS) as UserRole[];
    for (const role of allRoles) {
      if (RbacGuard.hasPermission(role, "customers:view_all")) {
        expect(RbacGuard.hasPermission(role, "customers:view")).toBe(true);
      }
    }
  });
});

describe("Seed data hygiene", () => {
  beforeAll(() => {
    // Ensure the store is initialised before asserting on seed contents.
    SEED_USERS.length;
  });

  it("uses only clearly-fictional @example.test addresses for seeded users", () => {
    for (const u of SEED_USERS) {
      expect(u.email.endsWith("@example.test")).toBe(true);
    }
  });

  it("gives every seeded user a password hash rather than a plaintext password", () => {
    for (const u of SEED_USERS) {
      // bcrypt hashes always start with the algorithm id and cost factor.
      expect(u.passwordHash ?? "").toMatch(/^\$2[aby]\$\d{2}\$/);
    }
  });

  it("marks every seeded customer as demo data via the (Demo) suffix", () => {
    for (const c of SEED_CUSTOMERS) {
      expect(c.companyName).toContain("(Demo)");
    }
  });
});
