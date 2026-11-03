import { describe, it, expect } from "vitest";
import { computeCaseCompleteness } from "./completeness";
import { SolutionCase, DynamicQuestionnaireAnswer, ExpertRequest } from "../domain/types";

/**
 * Case completeness indicator (master-prompt §24): per-section states with
 * specific missing information, percentage DERIVED from the sections.
 */

const NOW = "2026-10-24T12:00:00.000Z";

/** The zero-initialised questionnaire a brand-new case carries. */
const emptyQuestionnaire = {
  telephonyEndpointsCount: 0,
  telephonyCategory: "STANDARD",
  telephonyBreakdown: { executiveCount: 0, standardCount: 0, receptionistCount: 0, softphoneOnlyCount: 0 },
  hasLegacyIsdnT0T2: false,
  hasExistingSipTrunk: false,
  desiredTelephonyFeatures: [],
  telephonyAction: "RENEW",
  internetStatus: "NO_LINK",
  existingBandwidthDownMbps: 0,
  existingBandwidthUpMbps: 0,
  desiredBandwidthDownMbps: 0,
  desiredBandwidthUpMbps: 0,
  isSymmetricalRequired: false,
  gtrRequiredHours: 24,
  requiresCellularBackup: false,
  requiresMultiSiteSdWan: false,
  wifiCoverageRequired: false,
  wifiDesiredFeatures: [],
  wifiOutdoorRequired: false,
  hasExistingFirewall: false,
  firewallAgeYears: 0,
  firewallLicenseValid: false,
  requiredSecurityCapabilities: [],
  concurrentVpnUsersNeeded: 0,
  requiresCaptivePortal: false,
} as unknown as DynamicQuestionnaireAnswer;

function baseCase(overrides: Partial<SolutionCase> = {}): SolutionCase {
  return {
    id: "CASE-TEST-1",
    caseNumber: "CASE-2026-001",
    customerId: "CUST-1",
    title: "Test case",
    assignedCommercialId: "USR-COM-1",
    assignedCommercialName: "Commercial Agent (Demo)",
    participatingExpertDomains: [],
    lifecycleState: "DRAFT",
    priority: "NORMAL",
    classification: "INTERNAL",
    version: 0,
    completenessPercentage: 0,
    sites: [],
    existingAssets: [],
    questionnaire: emptyQuestionnaire,
    expertRequests: [],
    bomItems: [],
    offers: [],
    documents: [],
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function expertRequest(status: ExpertRequest["status"]): ExpertRequest {
  return {
    id: "EXP-REQ-1",
    caseId: "CASE-TEST-1",
    caseNumber: "CASE-2026-001",
    customerName: "AeroTech Solutions (Demo)",
    domain: "NETWORK_SDWAN",
    priority: "NORMAL",
    status,
    requestedByUserId: "USR-COM-1",
    requestedByUserName: "Commercial Agent (Demo)",
    questionTitle: "Capacity review",
    questionDetail: "Details",
    requestedDeadline: NOW,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

describe("computeCaseCompleteness", () => {
  it("reports specific missing sections for a brand-new case", () => {
    const result = computeCaseCompleteness(baseCase());

    expect(result.totalSections).toBe(8);
    expect(result.completeCount).toBe(2); // customer + "no open escalation"
    expect(result.percentage).toBe(Math.round((2 / 8) * 100));

    const byKey = Object.fromEntries(result.sections.map((s) => [s.key, s]));
    expect(byKey.sites.status).toBe("INCOMPLETE");
    expect(byKey.sites.detail.en).toContain("No site");
    expect(byKey.sites.detail.fr).toContain("Aucun site");
    expect(byKey.environment.status).toBe("INCOMPLETE");
    expect(byKey.intake.status).toBe("INCOMPLETE");
    expect(byKey.qualification.status).toBe("INCOMPLETE");
    expect(byKey.bom.status).toBe("INCOMPLETE");
    expect(byKey.offer.status).toBe("INCOMPLETE");
  });

  it("gives every section bilingual labels and details", () => {
    const result = computeCaseCompleteness(baseCase());
    for (const section of result.sections) {
      expect(section.label.en.length).toBeGreaterThan(0);
      expect(section.label.fr.length).toBeGreaterThan(0);
      expect(section.detail.en.length).toBeGreaterThan(0);
      expect(section.detail.fr.length).toBeGreaterThan(0);
    }
  });

  it("derives 100% only from a genuinely complete case", () => {
    const result = computeCaseCompleteness(
      baseCase({
      sites: [
        {
          id: "SITE-1",
          customerId: "CUST-1",
          siteName: "HQ",
          address: "1 rue de la Paix",
          postalCode: "75002",
          city: "Paris",
          country: "France",
          siteType: "HEADQUARTERS",
        } as any,
      ],
      existingAssets: [
        { id: "AST-1", customerId: "CUST-1", category: "FIREWALL", manufacturer: "Fortinet", model: "FGT-70F" } as any,
      ],
      questionnaire: {
        ...emptyQuestionnaire,
        telephonyEndpointsCount: 24,
        desiredBandwidthDownMbps: 1000,
      } as DynamicQuestionnaireAnswer,
      qualificationResult: {
        evaluatedAt: NOW,
        overallEligibility: "ELIGIBLE",
        items: [],
        missingInformationFlags: [],
        expertEscalationsNeeded: [],
        summary: { en: "ok", fr: "ok" },
      },
      expertRequests: [expertRequest("COMPLETED")],
      bomItems: [
        {
          id: "BOM-1",
          domain: "TELEPHONY",
          productCode: "PBX-01",
          productName: "Cloud PBX Enterprise User License",
          category: "LICENSE",
          quantity: 24,
          unit: "USER",
          capexUnitEur: 0,
          opexMonthlyUnitEur: 12,
          capexTotalEur: 0,
          opexMonthlyTotalEur: 288,
          mandatory: true,
          source: "AUTO_QUALIFICATION",
        },
      ],
      offers: [{ id: "OFF-1" } as any],
    })
    );

    expect(result.percentage).toBe(100);
    expect(result.completeCount).toBe(8);
    expect(result.sections.every((s) => s.status === "COMPLETE")).toBe(true);
  });

  it("flags pending specialist reviews as EXPERT_REVIEW, not as generic missing data", () => {
    const result = computeCaseCompleteness(
      baseCase({ expertRequests: [expertRequest("OPEN"), expertRequest("IN_PROGRESS"), expertRequest("COMPLETED")] })
    );

    const experts = result.sections.find((s) => s.key === "experts")!;
    expect(experts.status).toBe("EXPERT_REVIEW");
    expect(experts.detail.en).toContain("2 escalation(s)");
    expect(experts.detail.fr).toContain("2 escalade(s)");
    // The completed request must not count as pending.
    expect(result.percentage).toBeLessThan(100);
  });

  it("treats a questionnaire carrying any real signal as answered", () => {
    const result = computeCaseCompleteness(
      baseCase({ questionnaire: { ...emptyQuestionnaire, wifiCoverageRequired: true } as DynamicQuestionnaireAnswer })
    );
    expect(result.sections.find((s) => s.key === "intake")!.status).toBe("COMPLETE");
  });
});
