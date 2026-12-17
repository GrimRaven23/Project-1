"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-context";
import { useI18n } from "@/lib/i18n/context";
import { Shield, Lock, Mail, ArrowRight, AlertCircle } from "lucide-react";

/**
 * Login — a plain email/password form, in every environment.
 *
 * SECURITY: no demo personas, no one-click sign-in and no credential hints are
 * ever rendered here. Access is founded by the single ROOT administrator
 * (storage/database.ts), which provisions every other account through the
 * admin workspace (RBAC). Development-only conveniences live behind the
 * dev-only /api/dev endpoints, never in this page's markup.
 */

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();
  const { language, setLanguage } = useI18n();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) {
      setError(language === "fr" ? "Veuillez saisir votre email professionnel." : "Please enter your work email.");
      return;
    }
    if (!password) {
      setError(language === "fr" ? "Veuillez saisir votre mot de passe." : "Please enter your password.");
      return;
    }

    setLoading(true);
    setError(null);

    const res = await login(email, password);
    setLoading(false);

    if (res.success) {
      router.push("/");
    } else {
      setError(res.error || (language === "fr" ? "Échec de connexion." : "Authentication failed."));
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(59,130,246,0.15),rgba(255,255,255,0))] text-slate-100 flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      {/* Top Bar with Language Toggle */}
      <div className="absolute top-6 right-8 flex items-center gap-3">
        <span className="text-xs text-slate-600 dark:text-slate-400 font-medium">
          {language === "fr" ? "Langue :" : "Language:"}
        </span>
        <button
          type="button"
          onClick={() => setLanguage(language === "fr" ? "en" : "fr")}
          className="text-xs font-semibold px-3 py-1.5 rounded-md border border-slate-700 bg-slate-900/80 text-blue-400 hover:bg-slate-800 transition"
        >
          {language === "fr" ? "🇬🇧 English" : "🇫🇷 Français"}
        </button>
      </div>

      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-500 shadow-lg shadow-blue-500/25 mb-4">
          <Shield className="w-8 h-8 text-white" aria-hidden="true" />
        </div>
        <h1 className="text-3xl font-extrabold tracking-tight text-white">
          TelcoQualify <span className="text-blue-500">Enterprise</span>
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          {language === "fr"
            ? "Plateforme Commerciale & Qualification Technique Presales Telecom / FAI"
            : "Commercial Solution-Qualification & Presales Telecom Platform"}
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-xl px-4 sm:px-0">
        <div className="bg-slate-900/90 border border-slate-800 backdrop-blur-xl py-8 px-6 shadow-2xl rounded-2xl sm:px-10">
          {error && (
            <div role="alert" className="mb-6 rounded-lg bg-rose-950/50 border border-rose-800/80 p-4 text-sm text-rose-300 flex items-center gap-3">
              <AlertCircle className="w-5 h-5 flex-shrink-0 text-rose-400" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="login-email" className="block text-xs font-semibold uppercase tracking-wider text-slate-300">
                {language === "fr" ? "Identifiant Professionnel" : "Work Email Address"}
              </label>
              <div className="mt-1.5 relative rounded-md shadow-sm">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-600 dark:text-slate-400">
                  <Mail className="h-4 w-4" aria-hidden="true" />
                </div>
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={
                    language === "fr" ? "vous@entreprise.com" : "you@company.com"
                  }
                  className="block w-full pl-10 pr-3 py-2.5 bg-slate-950/60 border border-slate-700 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition"
                  required
                  autoComplete="username"
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between items-center">
                <label htmlFor="login-password" className="block text-xs font-semibold uppercase tracking-wider text-slate-300">
                  {language === "fr" ? "Mot de Passe" : "Password"}
                </label>
              </div>
              <div className="mt-1.5 relative rounded-md shadow-sm">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-600 dark:text-slate-400">
                  <Lock className="h-4 w-4" aria-hidden="true" />
                </div>
                <input
                  id="login-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="block w-full pl-10 pr-3 py-2.5 bg-slate-950/60 border border-slate-700 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition"
                  required
                  autoComplete="current-password"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex justify-center items-center gap-2 py-3 px-4 border border-transparent rounded-lg shadow-sm text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition disabled:opacity-50"
            >
              {loading ? (
                <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <span>{language === "fr" ? "Se Connecter" : "Sign In to Workspace"}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>

        {/* Security Notice */}
        <div className="mt-6 text-center text-xs text-slate-500">
          <p>
            {language === "fr"
              ? "Accès sécurisé réservé au personnel agréé. Conforme OWASP ASVS & RGPD."
              : "Authorized access only. Protected by RBAC & OWASP ASVS Level 2 standards."}
          </p>
        </div>
      </div>
    </div>
  );
}
