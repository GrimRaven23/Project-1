"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { AuthGuard } from "@/lib/auth/auth-guard";
import { useI18n } from "@/lib/i18n/context";
import { Navbar } from "./navbar";
import { Sidebar } from "./sidebar";

/**
 * Chooses between the bare auth pages and the guarded application shell.
 *
 * `/login` must not be wrapped by AuthGuard (it would redirect the very user
 * trying to authenticate) and must not render the authenticated Navbar/Sidebar.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { t } = useI18n();
  const isAuthPage = pathname === "/login";

  if (isAuthPage) {
    return <>{children}</>;
  }

  return (
    <AuthGuard>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-blue-600 focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-white focus:shadow-lg"
      >
        {t.navigation.skipToContent}
      </a>
      <Navbar />
      <div className="flex flex-1 overflow-hidden">
        <Sidebar />
        <main id="main-content" tabIndex={-1} className="flex-1 overflow-y-auto p-6 md:p-8 focus:outline-none">
          {children}
        </main>
      </div>
    </AuthGuard>
  );
}
