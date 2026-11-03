import { SolutionCase } from "../domain/types";

/**
 * Case completeness indicator (master-prompt §24).
 *
 * Answers, per section: what is recorded, what is missing, and who acts next —
 * NOT a single arbitrary percentage. The percentage shown is derived from the
 * section states (complete / total), so it can never drift from reality.
 *
 * SCOPE NOTE: this is a STRUCTURAL indicator computed from data actually
 * present in the case (sites, assets, questionnaire signals, qualification,
 * expert responses, BOM, offer). It deliberately encodes no telecom business
 * rules and gates nothing — expert eligibility and availability decisions
 * remain the qualification engine's job (master-prompt §41: never guess
 * business rules).
 */

export type CompletenessStatus = "COMPLETE" | "INCOMPLETE" | "EXPERT_REVIEW";

export type CompletenessSectionKey =
  | "customer"
  | "sites"
  | "environment"
  | "intake"
  | "qualification"
  | "experts"
  | "bom"
  | "offer";

export interface CompletenessSection {
  key: CompletenessSectionKey;
  label: { en: string; fr: string };
  status: CompletenessStatus;
  /** For COMPLETE: what is recorded. For incomplete states: what is missing. */
  detail: { en: string; fr: string };
}

export interface CaseCompleteness {
  sections: CompletenessSection[];
  completeCount: number;
  totalSections: number;
  /** Derived: completeCount / totalSections * 100, rounded. */
  percentage: number;
}

/** Expert requests that still need a specialist's action. */
const PENDING_EXPERT_STATUSES = new Set([
  "OPEN",
  "ASSIGNED",
  "IN_PROGRESS",
  "CLARIFICATION_REQUESTED",
]);

/**
 * True when at least one intake answer carries real signal. The create-case
 * flow writes a zero-initialised questionnaire, so an all-zero/all-false
 * object means "not yet filled in" rather than "user chose zero".
 */
function intakeAnswered(q: SolutionCase["questionnaire"] | undefined): boolean {
  if (!q) return false;
  return (
    (q.telephonyEndpointsCount ?? 0) > 0 ||
    (q.desiredBandwidthDownMbps ?? 0) > 0 ||
    (q.desiredBandwidthUpMbps ?? 0) > 0 ||
    (q.wifiCoverageRequired ?? false) === true ||
    (q.requiredSecurityCapabilities?.length ?? 0) > 0 ||
    (q.desiredTelephonyFeatures?.length ?? 0) > 0
  );
}

export function computeCaseCompleteness(sc: SolutionCase): CaseCompleteness {
  const pendingRequests = (sc.expertRequests ?? []).filter((r) =>
    PENDING_EXPERT_STATUSES.has(r.status)
  );
  const intakeDone = intakeAnswered(sc.questionnaire);

  const sections: CompletenessSection[] = [
    {
      key: "customer",
      label: { en: "Customer", fr: "Client" },
      // customerId is a constrained FK — a case cannot exist without one.
      status: "COMPLETE",
      detail: {
        en: sc.customer?.companyName ?? "Linked to customer record",
        fr: sc.customer?.companyName ?? "Fiche client rattachée",
      },
    },
    {
      key: "sites",
      label: { en: "Sites", fr: "Sites" },
      status: (sc.sites ?? []).length > 0 ? "COMPLETE" : "INCOMPLETE",
      detail:
        (sc.sites ?? []).length > 0
          ? {
              en: `${(sc.sites ?? []).length} site(s) recorded`,
              fr: `${(sc.sites ?? []).length} site(s) enregistré(s)`,
            }
          : {
              en: "No site recorded yet",
              fr: "Aucun site enregistré",
            },
    },
    {
      key: "environment",
      label: { en: "Existing environment", fr: "Environnement existant" },
      status: (sc.existingAssets ?? []).length > 0 ? "COMPLETE" : "INCOMPLETE",
      detail:
        (sc.existingAssets ?? []).length > 0
          ? {
              en: `${(sc.existingAssets ?? []).length} asset(s) inventoried`,
              fr: `${(sc.existingAssets ?? []).length} équipement(s) inventorié(s)`,
            }
          : {
              en: "No current equipment recorded (what the customer has today)",
              fr: "Aucun équipement actuel enregistré (ce que le client possède)",
            },
    },
    {
      key: "intake",
      label: { en: "Requirements intake", fr: "Recueil des besoins" },
      status: intakeDone ? "COMPLETE" : "INCOMPLETE",
      detail: intakeDone
        ? {
            en: "Telephony / network / Wi-Fi / security answers recorded",
            fr: "Réponses téléphonie / réseau / Wi-Fi / sécurité enregistrées",
          }
        : {
            en: "Intake questionnaire not yet answered (endpoints, bandwidth, Wi-Fi or security)",
            fr: "Questionnaire d'entrée non renseigné (postes, débit, Wi-Fi ou sécurité)",
          },
    },
    {
      key: "qualification",
      label: { en: "Qualification", fr: "Qualification" },
      status: sc.qualificationResult ? "COMPLETE" : "INCOMPLETE",
      detail: sc.qualificationResult
        ? {
            en: `Evaluated ${sc.qualificationResult.evaluatedAt}`,
            fr: `Évaluée le ${sc.qualificationResult.evaluatedAt}`,
          }
        : {
            en: "Qualification not yet run",
            fr: "Qualification pas encore exécutée",
          },
    },
    {
      key: "experts",
      label: { en: "Specialist reviews", fr: "Avis spécialistes" },
      status: pendingRequests.length > 0 ? "EXPERT_REVIEW" : "COMPLETE",
      detail:
        pendingRequests.length > 0
          ? {
              en: `${pendingRequests.length} escalation(s) awaiting a specialist response`,
              fr: `${pendingRequests.length} escalade(s) en attente d'avis spécialiste`,
            }
          : {
              en: "No open specialist escalation",
              fr: "Aucune escalade spécialiste ouverte",
            },
    },
    {
      key: "bom",
      label: { en: "Bill of materials", fr: "BOM" },
      status: (sc.bomItems ?? []).length > 0 ? "COMPLETE" : "INCOMPLETE",
      detail:
        (sc.bomItems ?? []).length > 0
          ? {
              en: `${(sc.bomItems ?? []).length} line item(s) proposed`,
              fr: `${(sc.bomItems ?? []).length} ligne(s) proposée(s)`,
            }
          : {
              en: "No BOM generated yet",
              fr: "BOM pas encore générée",
            },
    },
    {
      key: "offer",
      label: { en: "Offer draft", fr: "Projet d'offre" },
      status: (sc.offers ?? []).length > 0 ? "COMPLETE" : "INCOMPLETE",
      detail:
        (sc.offers ?? []).length > 0
          ? {
              en: `${(sc.offers ?? []).length} offer draft(s) prepared`,
              fr: `${(sc.offers ?? []).length} projet(s) d'offre préparé(s)`,
            }
          : {
              en: "No offer prepared yet",
              fr: "Aucun projet d'offre préparé",
            },
    },
  ];

  const completeCount = sections.filter((s) => s.status === "COMPLETE").length;
  const totalSections = sections.length;

  return {
    sections,
    completeCount,
    totalSections,
    percentage: Math.round((completeCount / totalSections) * 100),
  };
}
