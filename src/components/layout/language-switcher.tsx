"use client";

import React from "react";
import { useI18n } from "@/lib/i18n/context";
import { Globe } from "lucide-react";

export const LanguageSwitcher: React.FC = () => {
  const { language, setLanguage, t } = useI18n();

  return (
    <div
      role="group"
      aria-label={t.navigation.languageSwitcher}
      className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg border border-slate-200 dark:border-slate-700"
    >
      <Globe className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400 ml-1" aria-hidden="true" />
      <button
        type="button"
        aria-pressed={language === "fr"}
        aria-label="Français"
        onClick={() => setLanguage("fr")}
        className={`px-2 py-0.5 text-xs font-semibold rounded transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 ${
          language === "fr"
            ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-2xs"
            : "text-slate-700 dark:text-slate-300 hover:text-slate-900"
        }`}
      >
        FR
      </button>
      <button
        type="button"
        aria-pressed={language === "en"}
        aria-label="English"
        onClick={() => setLanguage("en")}
        className={`px-2 py-0.5 text-xs font-semibold rounded transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 ${
          language === "en"
            ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-2xs"
            : "text-slate-700 dark:text-slate-300 hover:text-slate-900"
        }`}
      >
        EN
      </button>
    </div>
  );
};
