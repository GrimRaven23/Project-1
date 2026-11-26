"use client";

import React, { useState } from "react";
import { CaseDocument } from "@/core/domain/types";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/utils";
import { useI18n, tr } from "@/lib/i18n/context";
import { UploadCloud, FileText, CheckCircle2, Clock, Sparkles, AlertCircle, FileDown } from "lucide-react";

interface DocumentUploaderProps {
  documents: CaseDocument[];
  onUpload: (file: File) => void;
  onValidateExtraction?: (docId: string) => void;
  onGenerateBrief?: () => void;
  uploadError?: string | null;
}

export const DocumentUploader: React.FC<DocumentUploaderProps> = ({
  documents,
  onUpload,
  onValidateExtraction,
  onGenerateBrief,
  uploadError
}) => {
  const { t, language } = useI18n();
  const [dragActive, setDragActive] = useState(false);

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") setDragActive(true);
    else if (e.type === "dragleave") setDragActive(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      onUpload(e.dataTransfer.files[0]);
    }
  };

  return (
    <div className="space-y-6">
      {onGenerateBrief && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-blue-200 dark:border-blue-900 bg-blue-50/60 dark:bg-blue-950/20 p-4">
          <div>
            <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">
              {t.documents.createBriefTitle}
            </h4>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
              {t.documents.createBriefDesc}
            </p>
          </div>
          <Button type="button" variant="telecom" size="sm" onClick={onGenerateBrief}>
            <FileDown className="w-4 h-4" aria-hidden="true" /> {t.documents.createBriefAction}
          </Button>
        </div>
      )}

      {uploadError && (
        <div role="alert" className="rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 p-3 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
          <span>{uploadError}</span>
        </div>
      )}

      {/* Upload Dropzone */}
      <div
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
        className={`border-2 border-dashed rounded-2xl p-8 text-center transition-all ${
          dragActive
            ? "border-blue-500 bg-blue-50/50 dark:bg-blue-950/30 scale-[1.01]"
            : "border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 hover:border-slate-300"
        }`}
      >
        <UploadCloud className="w-10 h-10 text-blue-600 dark:text-blue-400 mx-auto mb-3" aria-hidden="true" />
        <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200 mb-1">
          {t.documents.uploadTitle}
        </h4>
        <p className="text-xs text-slate-500 mb-4">{t.documents.uploadHint}</p>
        <label className="cursor-pointer inline-block">
          <span className="sr-only">{t.documents.browseFiles}</span>
          <Button type="button" variant="primary" size="sm" className="pointer-events-none" tabIndex={-1}>
            {t.documents.browseFiles}
          </Button>
          <input
            type="file"
            aria-label={t.documents.browseFiles}
            accept=".pdf,.docx,.xlsx,.csv,.txt,.png,.jpg,.jpeg"
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files[0]) {
                onUpload(e.target.files[0]);
                // Allow re-selecting the same file after a failed attempt.
                e.target.value = "";
              }
            }}
          />
        </label>
      </div>

      {/* Document List */}
      <div className="space-y-3">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
          {t.documents.attachedDocs} ({documents.length})
        </h4>

        {documents.length === 0 && (
          <p className="text-xs text-slate-500 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-4 text-center">
            {t.documents.emptyList}
          </p>
        )}

        {documents.map((doc) => (
          <div
            key={doc.id}
            className="flex items-center justify-between p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs"
          >
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
                <FileText className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-slate-100">{doc.originalFilename}</p>
                <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-0.5">
                  <span>{(doc.sizeBytes / 1024 / 1024).toFixed(2)} MB</span>
                  <span aria-hidden="true">•</span>
                  <span>
                    {t.documents.uploadedBy} {doc.uploadedByUserName} {t.documents.onDate}{" "}
                    {formatDate(doc.uploadedAt, language)}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {doc.scanStatus === "CLEAN" ? (
                <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-full border border-emerald-200">
                  <CheckCircle2 className="w-3 h-3" aria-hidden="true" /> {t.documents.scanClean}
                </span>
              ) : doc.scanStatus === "INFECTED" ? (
                <span className="flex items-center gap-1 text-[11px] font-semibold text-rose-600 bg-rose-50 dark:bg-rose-950/60 px-2 py-0.5 rounded-full border border-rose-200">
                  <AlertCircle className="w-3 h-3" aria-hidden="true" /> {tr(t.statuses, doc.scanStatus)}
                </span>
              ) : (
                <span className="flex items-center gap-1 text-[11px] font-semibold text-amber-600 bg-amber-50 dark:bg-amber-950/60 px-2 py-0.5 rounded-full border border-amber-200">
                  <Clock className="w-3 h-3" aria-hidden="true" /> {t.documents.scanPending}
                </span>
              )}

              {doc.extractionStatus === "EXTRACTED_DRAFT" && onValidateExtraction && (
                <Button
                  size="sm"
                  variant="telecom"
                  onClick={() => onValidateExtraction(doc.id)}
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" /> {t.documents.validateExtraction}
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
