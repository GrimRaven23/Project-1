"use client";

import React, { createContext, useContext, useState, useEffect } from "react";
import { Language, TranslationDictionary } from "./types";
import { en } from "./en";
import { fr } from "./fr";

interface I18nContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: TranslationDictionary;
}

const dictionaries: Record<Language, TranslationDictionary> = { en, fr };

const I18nContext = createContext<I18nContextType | undefined>(undefined);

const PAGE_TITLES: Record<Language, string> = {
  en: "TelcoQualify Enterprise | Telecom Solution-Qualification & Presales",
  fr: "TelcoQualify Enterprise | Qualification & Presales Telecom",
};

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Language>("fr");

  useEffect(() => {
    const saved = localStorage.getItem("telco_app_lang") as Language;
    if (saved && (saved === "fr" || saved === "en")) {
      setLanguageState(saved);
    }
  }, []);

  // Keep the document in sync with the active language: `<html lang>` drives
  // screen-reader pronunciation (WCAG 3.1.1/3.1.2) and `document.title` is the
  // page's accessible name in browser history/AT (WCAG 2.4.2).
  useEffect(() => {
    document.documentElement.lang = language;
    document.title = PAGE_TITLES[language];
  }, [language]);

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    localStorage.setItem("telco_app_lang", lang);
  };

  return (
    <I18nContext.Provider value={{ language, setLanguage, t: dictionaries[language] }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  const context = useContext(I18nContext);
  if (!context) {
    throw new Error("useI18n must be used within an I18nProvider");
  }
  return context;
}

/**
 * Enum/display-label lookup with a humanised fallback: values the dictionary
 * doesn't cover (new statuses, seed data) render as "TITLE CASE WORDS" instead
 * of raw SCREAMING_SNAKE_CASE — never a crash, never an untranslated code.
 */
export function tr(dict: Record<string, string>, value: string): string {
  return dict[value] ?? value.replace(/_/g, " ");
}
