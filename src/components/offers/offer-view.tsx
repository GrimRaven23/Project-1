"use client";

import React from "react";
import { SolutionCase } from "@/core/domain/types";
import { Button } from "@/components/ui/button";
import { useI18n, tr } from "@/lib/i18n/context";
import { useAuth } from "@/lib/auth/auth-context";
import { formatCurrency, formatDate } from "@/lib/utils";
import { FileText, CheckCircle2, ShieldCheck, Download, AlertCircle } from "lucide-react";

const escapeHtml = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

interface OfferViewProps {
  solutionCase: SolutionCase;
  onApproveOffer: (offerId: string) => void;
  onGenerateOffer: () => void;
}

export const OfferView: React.FC<OfferViewProps> = ({
  solutionCase,
  onApproveOffer,
  onGenerateOffer
}) => {
  const { t, language } = useI18n();
  const { hasPermission } = useAuth();
  const offer = solutionCase.offers?.[0];

  const canApprove = hasPermission("offers:approve");

  const handleDownloadProposal = () => {
    if (!offer) return;
    const assumptionsHtml = offer.technicalAssumptions
      .map((a) => `<li>${escapeHtml(a)}</li>`)
      .join("\n");
    const html = `<!DOCTYPE html>
<html lang="${language}">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(offer.title)} — ${escapeHtml(solutionCase.caseNumber)}</title>
<style>
  body { font-family: Georgia, 'Times New Roman', serif; margin: 40px auto; max-width: 800px; color: #0f172a; line-height: 1.5; }
  h1 { font-size: 22px; border-bottom: 2px solid #1e3a8a; padding-bottom: 8px; }
  h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.05em; color: #334155; margin-top: 24px; }
  .meta { color: #475569; font-size: 13px; margin-bottom: 20px; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin: 16px 0; }
  .card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px; background: #f8fafc; }
  .card .lbl { font-size: 11px; color: #475569; }
  .card .val { font-size: 18px; font-weight: bold; margin-top: 4px; }
  footer { margin-top: 32px; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 12px; }
  @media print { body { margin: 0; } }
</style>
</head>
<body>
<h1>${escapeHtml(offer.title)}</h1>
<p class="meta">${escapeHtml(solutionCase.caseNumber)} • ${escapeHtml(solutionCase.customer?.companyName ?? "—")} • ${escapeHtml(tr(t.statuses, offer.status))} (${escapeHtml(t.offer.versionLabel)}${offer.version})</p>
<h2>${escapeHtml(t.offer.executiveSummary)}</h2>
<p>${escapeHtml(offer.summaryExecutive)}</p>
<div class="grid">
  <div class="card"><div class="lbl">${escapeHtml(t.offer.totalSetupCapex)}</div><div class="val">${escapeHtml(formatCurrency(offer.totalCapexEur, language))}</div></div>
  <div class="card"><div class="lbl">${escapeHtml(t.offer.totalMonthlyOpex)}</div><div class="val">${escapeHtml(formatCurrency(offer.totalMonthlyOpexEur, language))} ${escapeHtml(t.common.monthly)}</div></div>
  <div class="card"><div class="lbl">${escapeHtml(t.offer.contractDuration)}</div><div class="val">${offer.contractTermMonths} ${escapeHtml(t.offer.monthsUnit)}</div></div>
</div>
<h2>${escapeHtml(t.offer.technicalAssumptions)}</h2>
<ul>${assumptionsHtml}</ul>
${offer.approvalDate ? `<p><strong>${escapeHtml(t.offer.approvedTitle)}</strong> — ${escapeHtml(t.offer.approvedOn)} ${escapeHtml(formatDate(offer.approvalDate, language))}</p>` : ""}
<footer>${escapeHtml(t.common.allRightsReserved)}</footer>
</body>
</html>`;
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${solutionCase.caseNumber}-offer-v${offer.version}.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  if (!offer) {
    return (
      <div className="text-center py-12 bg-slate-50 dark:bg-slate-900/50 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 p-8">
        <FileText className="w-10 h-10 text-blue-500 mx-auto mb-3 opacity-60" aria-hidden="true" />
        <h4 className="text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">
          {t.offer.emptyTitle}
        </h4>
        <p className="text-xs text-slate-500 max-w-md mx-auto mb-4">
          {t.offer.emptyHint}
        </p>
        <Button onClick={onGenerateOffer} variant="telecom" size="md">
          <FileText className="w-4 h-4" aria-hidden="true" /> {t.offer.generateDraft}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Proposal Card */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border border-blue-200">
                {tr(t.statuses, offer.status)}
              </span>
              <span className="text-xs font-mono text-slate-600 dark:text-slate-400">
                {t.offer.versionLabel}
                {offer.version}
              </span>
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{offer.title}</h3>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={handleDownloadProposal}
            >
              <Download className="w-4 h-4" aria-hidden="true" /> {t.offer.downloadProposal}
            </Button>
            {offer.status === "DRAFT" && canApprove && (
              <Button
                size="sm"
                variant="primary"
                onClick={() => onApproveOffer(offer.id)}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" /> {t.offer.approveOffer}
              </Button>
            )}
          </div>
        </div>

        {/* Executive Summary */}
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-2">
            {t.offer.executiveSummary}
          </h4>
          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl border border-slate-100 dark:border-slate-800">
            {offer.summaryExecutive}
          </p>
        </div>

        {/* Financial Recapitulation */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-blue-50/50 dark:bg-blue-950/20 p-4 rounded-xl border border-blue-100 dark:border-blue-900/30">
            <p className="text-[11px] font-semibold text-blue-700 dark:text-blue-400">{t.offer.totalSetupCapex}</p>
            <p className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1">
              {formatCurrency(offer.totalCapexEur, language)}
            </p>
          </div>

          <div className="bg-emerald-50/50 dark:bg-emerald-950/20 p-4 rounded-xl border border-emerald-100 dark:border-emerald-900/30">
            <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">{t.offer.totalMonthlyOpex}</p>
            <p className="text-xl font-bold text-emerald-700 dark:text-emerald-300 mt-1">
              {formatCurrency(offer.totalMonthlyOpexEur, language)} <span className="text-xs font-normal text-slate-500">{t.common.monthly}</span>
            </p>
          </div>

          <div className="bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl border border-slate-200 dark:border-slate-700">
            <p className="text-[11px] font-semibold text-slate-500">{t.offer.contractDuration}</p>
            <p className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1">
              {offer.contractTermMonths} {t.offer.monthsUnit}
            </p>
          </div>
        </div>

        {/* Technical Assumptions */}
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-2">
            {t.offer.technicalAssumptions}
          </h4>
          <ul className="space-y-1.5">
            {offer.technicalAssumptions.map((assumption, idx) => (
              <li
                key={idx}
                className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/40 px-3 py-2 rounded-lg border border-slate-100 dark:border-slate-800"
              >
                <ShieldCheck className="w-4 h-4 text-blue-500 shrink-0" aria-hidden="true" />
                <span>{assumption}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Manager Signoff Status */}
        {offer.approvalDate ? (
          <div className="flex items-center gap-3 bg-emerald-50 dark:bg-emerald-950/40 p-4 rounded-xl border border-emerald-200 dark:border-emerald-800">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" aria-hidden="true" />
            <div>
              <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                {t.offer.approvedTitle}
              </p>
              <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                {t.offer.approvedOn} {formatDate(offer.approvalDate, language)}
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3 bg-amber-50 dark:bg-amber-950/40 p-4 rounded-xl border border-amber-200 dark:border-amber-800">
            <AlertCircle className="w-5 h-5 text-amber-600" aria-hidden="true" />
            <div>
              <p className="text-xs font-bold text-amber-900 dark:text-amber-200">
                {t.offer.awaitingSignoff}
              </p>
              <p className="text-[11px] text-amber-700 dark:text-amber-400">
                {canApprove ? t.offer.approveHintManager : t.offer.approveHintSwitch}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
