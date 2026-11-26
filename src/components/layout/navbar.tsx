"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useI18n } from "@/lib/i18n/context";
import { LanguageSwitcher } from "./language-switcher";
import { RoleSwitcher } from "./role-switcher";
import { Radio, Search, LogOut } from "lucide-react";
import { useAuth } from "@/lib/auth/auth-context";
import { useRouter } from "next/navigation";

export const Navbar: React.FC = () => {
  const { t } = useI18n();
  const { logout, currentUser } = useAuth();
  const router = useRouter();
  const [navSearch, setNavSearch] = useState("");

  const handleLogout = async () => {
    await logout();
    router.push("/login");
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      const q = navSearch.trim();
      router.push(q ? `/cases?search=${encodeURIComponent(q)}` : "/cases");
    }
  };

  const logoutLabel = currentUser
    ? `${t.navigation.logout} (${currentUser.name})`
    : t.navigation.logout;

  return (
    <header className="sticky top-0 z-30 flex h-16 w-full items-center justify-between border-b border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 px-6 backdrop-blur-md">
      <div className="flex items-center gap-4">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-500/20">
            <Radio className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <span className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              {t.common.appName}
              <span className="bg-blue-100 text-blue-800 text-[10px] font-bold px-1.5 py-0.2 rounded border border-blue-200">
                v1.0
              </span>
            </span>
            <p className="text-[10px] text-slate-600 dark:text-slate-400 hidden sm:block">
              {t.common.tagline}
            </p>
          </div>
        </Link>
      </div>

      <div className="flex items-center gap-3">
        <div className="relative hidden md:block w-72">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
          <input
            type="text"
            value={navSearch}
            onChange={(e) => setNavSearch(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder={t.common.search}
            aria-label={t.common.search}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-9 pr-4 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>

        <LanguageSwitcher />
        <RoleSwitcher />

        <div className="flex items-center gap-1.5 border-l border-slate-200 dark:border-slate-800 pl-3">
          {/* F-UX-03: no fake notifications bell — email (Mailpit in dev, SMTP in prod)
              is the notification channel. */}
          <button
            type="button"
            onClick={handleLogout}
            title={logoutLabel}
            aria-label={logoutLabel}
            className="p-2 text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
};
