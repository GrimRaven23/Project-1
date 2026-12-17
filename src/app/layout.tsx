import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AuthProvider } from "@/lib/auth/auth-context";
import { I18nProvider } from "@/lib/i18n/context";
import { AppShell } from "@/components/layout/app-shell";

export const metadata: Metadata = {
  title: "TelcoQualify Enterprise | Telecom Solution-Qualification & Presales",
  description: "Enterprise commercial intelligence, solution qualification, and presales workflow platform for Telecommunications & ISPs.",
};

// Viewport/theme-color live in their own segment export (Metadata no longer
// carries them). Colors mirror the app shell: slate-100 light / slate-950 dark.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f1f5f9" },
    { media: "(prefers-color-scheme: dark)", color: "#020617" },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="fr" className="h-full">
      <body className="h-full flex flex-col bg-slate-100/60 dark:bg-slate-950">
        <AuthProvider>
          <I18nProvider>
            <AppShell>{children}</AppShell>
          </I18nProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
