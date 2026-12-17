"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import dynamic from "next/dynamic";
import { SolutionCase, DynamicQuestionnaireAnswer, ExpertRequest, AuditLogEntry } from "@/core/domain/types";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { QualificationView } from "@/components/qualification/qualification-view";
import { useAuth } from "@/lib/auth/auth-context";
import { useI18n, tr } from "@/lib/i18n/context";
import { computeCaseCompleteness } from "@/core/case/completeness";
import { apiGet, apiSend, ApiError } from "@/lib/api/client";
import { formatCurrency } from "@/lib/utils";
import {
  ArrowLeft,
  Building2,
  Phone,
  Shield,
  Sparkles,
  Headphones,
  FileSpreadsheet,
  FileText,
  History,
  FileDown,
  AlertCircle,
  Loader2,
  Plus
} from "lucide-react";

/**
 * Heavy tab panels are split out of the main case-workspace chunk: they are
 * only needed once their tab opens (perf: the default Qualification tab still
 * loads statically with the page).
 */
function TabSpinner() {
  return (
    <div role="status" className="py-10 flex items-center justify-center">
      <Loader2 className="w-5 h-5 animate-spin text-slate-600 dark:text-slate-400" aria-hidden="true" />
    </div>
  );
}

const QuestionnaireForm = dynamic(
  () => import("@/components/forms/questionnaire-form").then((m) => m.QuestionnaireForm),
  { ssr: false, loading: () => <TabSpinner /> }
);
const BomTable = dynamic(
  () => import("@/components/bom/bom-table").then((m) => m.BomTable),
  { ssr: false, loading: () => <TabSpinner /> }
);
const OfferView = dynamic(
  () => import("@/components/offers/offer-view").then((m) => m.OfferView),
  { ssr: false, loading: () => <TabSpinner /> }
);
const CaseTimeline = dynamic(
  () => import("@/components/cases/case-timeline").then((m) => m.CaseTimeline),
  { ssr: false, loading: () => <TabSpinner /> }
);
const DocumentUploader = dynamic(
  () => import("@/components/documents/document-uploader").then((m) => m.DocumentUploader),
  { ssr: false, loading: () => <TabSpinner /> }
);
const ExpertTriageModal = dynamic(
  () => import("@/components/experts/expert-triage-modal").then((m) => m.ExpertTriageModal),
  { ssr: false, loading: () => <TabSpinner /> }
);

export default function CaseDetailPage() {
  const params = useParams();
  const router = useRouter();
  const caseId = params?.id as string;
  const { t, language } = useI18n();
  const { hasPermission } = useAuth();

  const [solutionCase, setSolutionCase] = useState<SolutionCase | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [docError, setDocError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState("qualification");
  const [selectedExpertRequest, setSelectedExpertRequest] = useState<ExpertRequest | null>(null);
  const [isQualifying, setIsQualifying] = useState(false);

  const canRunQualification = hasPermission("qualification:run");
  const canEditBom = hasPermission("bom:edit");
  const canCreateOffer = hasPermission("offers:create");
  const canEscalate = hasPermission("expert_requests:create");
  const canViewAudit = hasPermission("audit:view");
  const canUploadDocs = hasPermission("documents:upload");
  const canViewDocs = canUploadDocs || hasPermission("documents:download");

  const loadCase = useCallback(async () => {
    if (!caseId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiGet<{ data: SolutionCase }>(`/api/cases/${caseId}`);
      setSolutionCase(res.data);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : t.case.loadError);
    } finally {
      setLoading(false);
    }
  }, [caseId, t.case.loadError]);

  const loadAudit = useCallback(async () => {
    if (!caseId || !canViewAudit) return;
    try {
      const res = await apiGet<{ data: AuditLogEntry[] }>(
        `/api/audit?caseId=${encodeURIComponent(caseId)}&limit=200`
      );
      setAuditLogs(res.data || []);
    } catch {
      // Audit view is supplementary — the case still renders without it.
    }
  }, [caseId, canViewAudit]);

  useEffect(() => {
    void loadCase();
  }, [loadCase]);

  useEffect(() => {
    void loadAudit();
  }, [loadAudit]);

  /** Apply a server response and surface any error inline. */
  const applyUpdate = async (fn: () => Promise<{ data?: unknown; updatedCase?: SolutionCase }>) => {
    setActionError(null);
    try {
      const res = await fn();
      if (res.updatedCase) setSolutionCase(res.updatedCase);
      else await loadCase();
      await loadAudit();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : t.case.actionFailed);
    }
  };

  const handleSaveQuestionnaire = async (updatedQ: DynamicQuestionnaireAnswer) => {
    if (!solutionCase) return;
    await applyUpdate(() =>
      apiSend<{ updatedCase: SolutionCase }>(`/api/cases/${solutionCase.id}`, "PUT", {
        questionnaire: updatedQ
      })
    );
  };

  const handleRunQualification = async () => {
    if (!solutionCase) return;
    setIsQualifying(true);
    await applyUpdate(() =>
      apiSend<{ data: unknown; updatedLifecycleState: string }>(
        `/api/cases/${solutionCase.id}/qualify`,
        "POST"
      )
    );
    setIsQualifying(false);
  };

  const handleGenerateBom = async () => {
    if (!solutionCase) return;
    await applyUpdate(() =>
      apiSend<{ updatedCase: SolutionCase }>(`/api/cases/${solutionCase.id}/bom`, "POST")
    );
    setActiveTab("bom");
  };

  const handleEscalateExpert = async (domain: string) => {
    if (!solutionCase) return;
    await applyUpdate(() =>
      apiSend<{ updatedCase: SolutionCase }>(`/api/cases/${solutionCase.id}/expert-request`, "POST", {
        domain,
        questionTitle: `${domain.replace(/_/g, " ")} Architecture & Throughput Review`,
        questionDetail: `Specialist review requested for case ${solutionCase.caseNumber}. Please validate capacity constraints, topology and provide BOM line items.`,
        priority: "HIGH"
      })
    );
    setActiveTab("experts");
  };

  const handleSaveExpertResponse = async (requestId: string, response: any) => {
    if (!solutionCase) return;
    await applyUpdate(() =>
      apiSend<{ updatedCase: SolutionCase }>(`/api/cases/${solutionCase.id}/expert-request`, "PUT", {
        requestId,
        status: "COMPLETED",
        clientSafeRecommendation: response.clientSafeRecommendation,
        internalNotes: response.internalNotes,
        technicalRisks: response.technicalRisks,
        suggestedBomItems: response.suggestedBomItems,
        technicalAlternatives: response.technicalAlternatives
      })
    );
  };

  const handleApproveOffer = async (offerId: string) => {
    if (!solutionCase) return;
    await applyUpdate(() =>
      apiSend<{ updatedCase: SolutionCase }>(`/api/cases/${solutionCase.id}/offer`, "PUT", {
        offerId,
        status: "APPROVED"
      })
    );
  };

  const handleGenerateOfferDraft = async () => {
    if (!solutionCase) return;
    await applyUpdate(() =>
      apiSend<{ updatedCase: SolutionCase }>(`/api/cases/${solutionCase.id}/offer`, "POST", {
        title: `Proposition Commerciale & Technique Globale - ${solutionCase.customer?.companyName}`,
        contractTermMonths: 36
      })
    );
  };

  /** Attach document metadata to the case (POST /api/cases/[id]/documents). */
  const handleUploadDocument = async (file: File) => {
    if (!solutionCase) return;
    setDocError(null);
    try {
      const res = await apiSend<{ data: unknown; updatedCase: SolutionCase }>(
        `/api/cases/${solutionCase.id}/documents`,
        "POST",
        { fileName: file.name, fileSizeBytes: file.size, mimeType: file.type || undefined }
      );
      if (res.updatedCase) setSolutionCase(res.updatedCase);
      else await loadCase();
    } catch (err) {
      setDocError(err instanceof ApiError ? err.message : t.documents.attachFailed);
    }
  };

  /**
   * "Create a document": generate a self-contained case brief (HTML, opens in
   * any browser and prints to PDF) from the live case data — no server round
   * trip, no external service, works offline.
   */
  const handleDownloadBrief = () => {
    if (!solutionCase) return;
    const comp = computeCaseCompleteness(solutionCase);
    const offers = solutionCase.offers || [];
    const rows: Array<[string, string]> = [
      [t.case.caseNumber, solutionCase.caseNumber],
      [t.case.title, solutionCase.title],
      [t.case.customer, solutionCase.customer?.companyName ?? "—"],
      [t.case.commercialOwner, solutionCase.assignedCommercialName ?? "—"],
      [t.case.currentLifecycleState, tr(t.statuses, solutionCase.lifecycleState)],
      [t.common.priority, tr(t.priorities, solutionCase.priority)],
      [t.case.caseCompleteness, `${comp.percentage}%`],
      [t.case.sites, String((solutionCase.sites || []).length)],
      [t.case.existingAssets, String((solutionCase.existingAssets || []).length)],
      [t.case.bom, String((solutionCase.bomItems || []).length)],
      [
        t.case.commercialOffer,
        offers.length > 0 ? formatCurrency(offers[0].totalCapexEur, language) : "—"
      ]
    ];
    const esc = (s: string) =>
      s
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    const html = `<!DOCTYPE html>
<html lang="${language}">
<head>
<meta charset="utf-8" />
<title>${esc(t.case.briefTitle)} — ${esc(solutionCase.caseNumber)}</title>
<style>
  body { font-family: Georgia, 'Times New Roman', serif; margin: 40px auto; max-width: 800px; color: #0f172a; }
  h1 { font-size: 22px; border-bottom: 2px solid #1e3a8a; padding-bottom: 8px; }
  .sub { color: #334155; font-size: 15px; }
  table { width: 100%; border-collapse: collapse; margin-top: 16px; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #cbd5e1; font-size: 14px; }
  th { width: 38%; color: #334155; background: #f1f5f9; }
  footer { margin-top: 28px; font-size: 12px; color: #64748b; }
  @media print { body { margin: 0; } }
</style>
</head>
<body>
<h1>${esc(t.case.briefTitle)}</h1>
<p class="sub"><strong>${esc(solutionCase.caseNumber)}</strong> — ${esc(solutionCase.title)}</p>
<table>
${rows.map(([k, v]) => `  <tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("\n")}
</table>
<footer>${esc(t.common.allRightsReserved)}</footer>
</body>
</html>`;
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${solutionCase.caseNumber}-brief.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div role="status" className="py-20 flex items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> {t.case.loadingCase}
      </div>
    );
  }

  if (loadError || !solutionCase) {
    return (
      <div className="text-center py-20 space-y-3">
        <p role="alert" className="text-sm text-rose-600 flex items-center justify-center gap-2">
          <AlertCircle className="w-4 h-4" aria-hidden="true" /> {loadError || t.case.caseNotFound}
        </p>
        <ButtonLink href="/cases" variant="outline" size="sm">
          <ArrowLeft className="w-4 h-4" aria-hidden="true" /> {t.case.backToCases}
        </ButtonLink>
      </div>
    );
  }

  const sites = solutionCase.sites || [];
  const existingAssets = solutionCase.existingAssets || [];
  const expertRequests = solutionCase.expertRequests || [];
  const bomItems = solutionCase.bomItems || [];
  const documents = solutionCase.documents || [];
  // §24 completeness: section states computed from real case contents; the
  // percentage shown is derived from them (never entered or trusted).
  const completeness = computeCaseCompleteness(solutionCase);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* Back link & Top Meta */}
      <div className="flex items-center justify-between">
        <Link
          href="/cases"
          className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" /> {t.case.backToCases}
        </Link>
        <div className="flex items-center gap-2">
          <Badge status={solutionCase.lifecycleState}>
            {tr(t.statuses, solutionCase.lifecycleState)}
          </Badge>
          <Badge priority={solutionCase.priority}>
            {tr(t.priorities, solutionCase.priority)} {t.common.priority}
          </Badge>
        </div>
      </div>

      {actionError && (
        <div role="alert" className="rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 p-3 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Case Header Card */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 px-2.5 py-0.5 rounded border border-blue-200 dark:border-blue-900">
                {solutionCase.caseNumber}
              </span>
              <span className="text-xs text-slate-500" aria-hidden="true">•</span>
              <span className="text-xs text-slate-500">
                {t.common.version} {solutionCase.version}
              </span>
            </div>
            <h1 className="text-xl font-extrabold text-slate-900 dark:text-slate-100">
              {solutionCase.title}
            </h1>
          </div>

          <div className="flex items-center gap-3">
            {canViewDocs && (
              <Button onClick={handleDownloadBrief} variant="outline" size="md">
                <FileDown className="w-4 h-4" aria-hidden="true" /> {t.case.generateBrief}
              </Button>
            )}
            {canRunQualification && (
              <Button onClick={handleRunQualification} disabled={isQualifying} variant="telecom" size="md">
                {isQualifying ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                )}{" "}
                {t.case.runQualification}
              </Button>
            )}
          </div>
        </div>

        {/* Customer & Sites Summary Ribbon */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div>
            <p className="text-slate-500 text-[11px]">{t.case.customerAccount}</p>
            <p className="font-bold text-slate-800 dark:text-slate-200">
              {solutionCase.customer?.companyName}
            </p>
          </div>
          <div>
            <p className="text-slate-500 text-[11px]">{t.case.commercialOwner}</p>
            <p className="font-bold text-slate-800 dark:text-slate-200">
              {solutionCase.assignedCommercialName}
            </p>
          </div>
          <div>
            <p className="text-slate-500 text-[11px]">{t.case.sitesConnected}</p>
            <p className="font-bold text-slate-800 dark:text-slate-200">
              {sites.length} {t.dashboard.sitesUnit}
            </p>
          </div>
          <div>
            <p className="text-slate-500 text-[11px]">{t.case.hardwareBaseline}</p>
            <p className="font-bold text-slate-800 dark:text-slate-200">
              {existingAssets.length} {t.case.assetsCount}
            </p>
          </div>
        </div>

        {/* Case completeness (master-prompt §24): section-level states with
            specific missing information — not an arbitrary percentage. The
            percentage is derived from the sections shown below. */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-slate-500 text-[11px] font-semibold uppercase tracking-wide">
              {t.case.caseCompleteness}
            </p>
            <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
              {completeness.percentage}% · {completeness.completeCount}/{completeness.totalSections}{" "}
              {t.case.sectionsUnit}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {completeness.sections.map((section) => (
              <span
                key={section.key}
                title={section.detail[language]}
                className={[
                  "inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold",
                  section.status === "COMPLETE"
                    ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400"
                    : section.status === "EXPERT_REVIEW"
                      ? "bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-900 text-blue-700 dark:text-blue-400"
                      : "bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-500",
                ].join(" ")}
              >
                <span aria-hidden="true">
                  {section.status === "COMPLETE" ? "✓" : section.status === "EXPERT_REVIEW" ? "◆" : "!"}
                </span>
                {section.label[language]}
              </span>
            ))}
          </div>
          {completeness.sections.some((s) => s.status !== "COMPLETE") && (
            <ul className="grid sm:grid-cols-2 gap-x-4 gap-y-1">
              {completeness.sections
                .filter((section) => section.status !== "COMPLETE")
                .map((section) => (
                  <li
                    key={section.key}
                    className={[
                      "text-[11px] flex items-start gap-1.5",
                      section.status === "EXPERT_REVIEW"
                        ? "text-blue-600 dark:text-blue-400"
                        : "text-amber-700 dark:text-amber-500",
                    ].join(" ")}
                  >
                    <span className="font-bold" aria-hidden="true">
                      {section.status === "EXPERT_REVIEW" ? "◆" : "!"}
                    </span>
                    <span>
                      <strong>{section.label[language]}:</strong> {section.detail[language]}
                    </span>
                  </li>
                ))}
            </ul>
          )}
        </div>
      </div>

      {/* Main Multi-Domain Tabs */}
      <Tabs defaultValue="qualification" value={activeTab} onValueChange={setActiveTab}>
        <TabsList
          className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-8 w-full p-1.5 h-auto"
          aria-label={t.case.qualification}
        >
          <TabsTrigger value="qualification" icon={<Sparkles className="w-4 h-4" aria-hidden="true" />}>
            {t.case.tabQualification}
          </TabsTrigger>
          <TabsTrigger value="requirements" icon={<Phone className="w-4 h-4" aria-hidden="true" />}>
            {t.case.tabIntake}
          </TabsTrigger>
          <TabsTrigger value="assets" icon={<Shield className="w-4 h-4" aria-hidden="true" />}>
            {t.case.tabAssets}
          </TabsTrigger>
          <TabsTrigger
            value="experts"
            icon={<Headphones className="w-4 h-4" aria-hidden="true" />}
            badge={
              expertRequests.length > 0 ? (
                <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-white text-[10px]">
                  {expertRequests.length}
                </span>
              ) : undefined
            }
          >
            {t.case.tabSpecialists}
          </TabsTrigger>
          <TabsTrigger value="bom" icon={<FileSpreadsheet className="w-4 h-4" aria-hidden="true" />}>
            {t.case.tabBom} ({bomItems.length})
          </TabsTrigger>
          <TabsTrigger value="offers" icon={<FileText className="w-4 h-4" aria-hidden="true" />}>
            {t.case.tabOffers}
          </TabsTrigger>
          {canViewDocs && (
            <TabsTrigger value="documents" icon={<FileText className="w-4 h-4" aria-hidden="true" />}>
              {t.documents.tabLabel} ({documents.length})
            </TabsTrigger>
          )}
          <TabsTrigger value="timeline" icon={<History className="w-4 h-4" aria-hidden="true" />}>
            {t.case.tabAudit}
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Qualification */}
        <TabsContent value="qualification">
          <QualificationView
            solutionCase={solutionCase}
            onRunQualification={handleRunQualification}
            onEscalateExpert={handleEscalateExpert}
            onGenerateBom={handleGenerateBom}
            isRunning={isQualifying}
          />
        </TabsContent>

        {/* Tab 2: Dynamic Questionnaire */}
        <TabsContent value="requirements">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-4">
              {t.case.structuredRequirements}
            </h2>
            <QuestionnaireForm
              initialData={solutionCase.questionnaire}
              onSave={handleSaveQuestionnaire}
            />
          </div>
        </TabsContent>

        {/* Tab 3: Sites & Assets Delta */}
        <TabsContent value="assets">
          <div className="space-y-6">
            {/* Sites */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs space-y-4">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-blue-600" aria-hidden="true" />
                {t.case.sitesHeading} ({sites.length})
              </h2>
              {sites.length === 0 ? (
                <p className="text-xs text-slate-500">{t.case.noSites}</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {sites.map((site) => (
                    <div
                      key={site.id}
                      className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40 space-y-2"
                    >
                      <p className="font-bold text-xs text-slate-900 dark:text-slate-100">
                        {site.siteName}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {site.address}, {site.postalCode} {site.city}
                      </p>
                      <div className="flex flex-wrap gap-2 text-[11px] text-slate-600 dark:text-slate-300 pt-1">
                        <span className="bg-white dark:bg-slate-900 px-2 py-0.5 rounded border">
                          {site.totalStaffCount} {t.case.staff}
                        </span>
                        <span className="bg-white dark:bg-slate-900 px-2 py-0.5 rounded border">
                          {site.areaSquareMeters} m²
                        </span>
                        <span className="bg-white dark:bg-slate-900 px-2 py-0.5 rounded border">
                          {site.areas?.smallOfficesCount || 0} {t.case.offices}
                        </span>
                        <span className="bg-white dark:bg-slate-900 px-2 py-0.5 rounded border">
                          {site.areas?.meetingRoomsCount || 0} {t.case.meetingRooms}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Existing Hardware Assets */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs space-y-4">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Shield className="w-4 h-4 text-purple-600" aria-hidden="true" />
                {t.case.assetsHeading} ({existingAssets.length})
              </h2>
              {existingAssets.length === 0 ? (
                <p className="text-xs text-slate-500">{t.case.noAssets}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <caption className="sr-only">{t.case.assetsHeading}</caption>
                    <thead className="bg-slate-50 dark:bg-slate-800 border-b text-slate-500 uppercase">
                      <tr>
                        <th scope="col" className="py-2.5 px-3">{t.case.colSite}</th>
                        <th scope="col" className="py-2.5 px-3">{t.case.colCategory}</th>
                        <th scope="col" className="py-2.5 px-3">{t.case.colManufacturer}</th>
                        <th scope="col" className="py-2.5 px-3">{t.case.colInstallYear}</th>
                        <th scope="col" className="py-2.5 px-3">{t.case.colLicenseStatus}</th>
                        <th scope="col" className="py-2.5 px-3">{t.case.colDelta}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {existingAssets.map((asset) => (
                        <tr key={asset.id}>
                          <td className="py-2.5 px-3 font-semibold">{asset.siteName}</td>
                          <td className="py-2.5 px-3">
                            <Badge domain={asset.domain}>{asset.category}</Badge>
                          </td>
                          <td className="py-2.5 px-3 font-bold">
                            {asset.manufacturer} {asset.model}
                          </td>
                          <td className="py-2.5 px-3">{asset.installYear}</td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                                asset.licenseStatus === "EXPIRED"
                                  ? "bg-red-100 text-red-800"
                                  : "bg-emerald-100 text-emerald-800"
                              }`}
                            >
                              {tr(t.statuses, asset.licenseStatus)}
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="font-bold text-orange-600">
                              {tr(t.statuses, asset.deltaStatus || "INVESTIGATE")}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </TabsContent>

        {/* Tab 4: Specialist Expert Reviews */}
        <TabsContent value="experts">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {t.case.expertsHeading} ({expertRequests.length})
              </h2>
              {canEscalate && (
                <Button size="sm" variant="outline" onClick={() => handleEscalateExpert("NETWORK_SDWAN")}>
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" /> {t.case.newEscalation}
                </Button>
              )}
            </div>

            {expertRequests.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl">
                {t.case.noEscalations}
              </div>
            ) : (
              expertRequests.map((req) => (
                <div
                  key={req.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Badge domain={req.domain}>{tr(t.domains, req.domain)}</Badge>
                      <Badge priority={req.priority}>
                        {tr(t.priorities, req.priority)} {t.common.priority}
                      </Badge>
                    </div>
                    <span
                      className={`text-xs font-bold px-2 py-0.5 rounded ${
                        req.status === "COMPLETED"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {tr(t.statuses, req.status)}
                    </span>
                  </div>

                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {req.questionTitle}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{req.questionDetail}</p>

                  {req.response && (
                    <div className="bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
                      <p className="text-[11px] font-bold text-slate-500 uppercase">
                        {t.case.recommendationBy} {req.response.expertUserName}:
                      </p>
                      <p className="text-xs text-slate-800 dark:text-slate-200 font-medium">
                        {req.response.clientSafeRecommendation}
                      </p>
                    </div>
                  )}

                  <div className="flex justify-end">
                    <Button size="sm" variant="outline" onClick={() => setSelectedExpertRequest(req)}>
                      {t.case.openFullReview}
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </TabsContent>

        {/* Tab 5: Bill of Materials */}
        <TabsContent value="bom">
          <div className="space-y-3">
            {canEditBom && (
              <div className="flex justify-end">
                <Button size="sm" variant="outline" onClick={handleGenerateBom}>
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" /> {t.case.regenerateBom}
                </Button>
              </div>
            )}
            <BomTable items={bomItems} />
          </div>
        </TabsContent>

        {/* Tab 6: Commercial Offer */}
        <TabsContent value="offers">
          <OfferView
            solutionCase={solutionCase}
            onApproveOffer={handleApproveOffer}
            onGenerateOffer={handleGenerateOfferDraft}
          />
        </TabsContent>

        {/* Tab 7: Documents & RFPs */}
        {canViewDocs && (
          <TabsContent value="documents">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs">
              {canUploadDocs ? (
                <DocumentUploader
                  documents={documents}
                  onUpload={handleUploadDocument}
                  onGenerateBrief={handleDownloadBrief}
                  uploadError={docError}
                />
              ) : (
                <div className="space-y-4">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {t.documents.attachedDocs} ({documents.length})
                  </h2>
                  {documents.length === 0 ? (
                    <p className="text-xs text-slate-500">{t.documents.emptyList}</p>
                  ) : (
                    <ul className="space-y-2">
                      {documents.map((doc) => (
                        <li
                          key={doc.id}
                          className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-800 text-xs"
                        >
                          <span className="font-bold text-slate-900 dark:text-slate-100">
                            {doc.originalFilename}
                          </span>
                          <span className="text-slate-500">
                            {(doc.sizeBytes / 1024 / 1024).toFixed(2)} MB
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </TabsContent>
        )}

        {/* Tab 8: Timeline & Audit */}
        <TabsContent value="timeline">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs">
            {canViewAudit ? (
              <CaseTimeline logs={auditLogs} />
            ) : (
              <p className="text-xs text-slate-500">{t.case.auditPermission}</p>
            )}
          </div>
        </TabsContent>
      </Tabs>

      {/* Expert Triage Modal */}
      {selectedExpertRequest && (
        <ExpertTriageModal
          isOpen={true}
          onClose={() => setSelectedExpertRequest(null)}
          request={selectedExpertRequest}
          onSaveResponse={handleSaveExpertResponse}
        />
      )}
    </div>
  );
}
