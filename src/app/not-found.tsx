"use client";

import React from "react";
import Link from "next/link";
import { useI18n } from "@/lib/i18n/context";
import { FileQuestion, ArrowLeft } from "lucide-react";

export default function NotFound() {
  const { t } = useI18n();

  return (
    <div className="min-h-[60vh] flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center shadow-sm">
        <div className="mx-auto w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mb-4">
          <FileQuestion className="w-6 h-6 text-slate-600 dark:text-slate-300" aria-hidden="true" />
        </div>
        <p className="text-xs font-mono font-bold text-blue-600 uppercase tracking-wider mb-1">
          404
        </p>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white mb-2">
          {t.errors.notFoundTitle}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mb-6">
          {t.errors.notFoundDesc}
        </p>
        <Link
          href="/"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          {t.errors.backHome}
        </Link>
      </div>
    </div>
  );
}
