"use client";

import React, { useState, useEffect } from "react";
import { ROLE_PERMISSIONS } from "@/core/security/rbac";
import { UserRole } from "@/core/domain/types";
import { useI18n, tr } from "@/lib/i18n/context";
import { useAuth } from "@/lib/auth/auth-context";
import {
  Settings,
  Shield,
  Users,
  Check,
  Lock,
  AlertCircle,
  Loader2,
  UserPlus,
} from "lucide-react";

/** Non-secret fields of a platform account, as served by /api/admin/users. */
interface DirectoryUser {
  id: string;
  name: string;
  email: string;
  role: string;
  department: string;
  isActive: boolean;
}

/**
 * Module-scope fetcher so the create/patch handlers can refresh the
 * directory without prop-drilling. Throws "FORBIDDEN" (403) so the caller
 * can distinguish RBAC denial from a transient failure.
 */
async function fetchDirectory(): Promise<DirectoryUser[]> {
  const res = await fetch("/api/admin/users", { credentials: "same-origin" });
  if (res.status === 403) throw new Error("FORBIDDEN");
  if (!res.ok) throw new Error("REQUEST_FAILED");
  const body = await res.json();
  return body.data ?? [];
}

const ALL_ROLES: UserRole[] = [
  "SUPER_ADMIN",
  "PLATFORM_ADMIN",
  "COMMERCIAL_AGENT",
  "COMMERCIAL_MANAGER",
  "PRESALES_ENGINEER",
  "NETWORK_EXPERT",
  "TELEPHONY_EXPERT",
  "SECURITY_EXPERT",
  "OPERATIONS_PROVISIONING",
  "AUDITOR_COMPLIANCE",
];

export default function AdminPage() {
  const { t } = useI18n();
  // Role display labels are translated with a humanised fallback for any
  // value the dictionary doesn't cover.
  const roleLabel = (r: string) => tr(t.roles, r);
  const { hasPermission, currentUser } = useAuth();

  // F-SEC-02: this page used to `import { SEED_USERS }`, which bundled the
  // demo password hash and every seeded identity into client JS and rendered
  // a static list instead of real accounts. The directory now comes from the
  // RBAC-protected /api/admin/users endpoint, and is only requested when the
  // session holds admin:manage_users (no guaranteed-403 fetch).
  const canManageUsers = hasPermission("admin:manage_users");
  const [directory, setDirectory] = useState<DirectoryUser[] | null>(null);
  const [directoryState, setDirectoryState] = useState<"loading" | "ready" | "error" | "denied">(
    "loading"
  );

  // Provisioning feedback (create + row actions share these banners).
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Create-account form state.
  const [formName, setFormName] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formDepartment, setFormDepartment] = useState("");
  const [formPassword, setFormPassword] = useState("");
  const [formRole, setFormRole] = useState<UserRole>("COMMERCIAL_AGENT");

  const refreshDirectory = async () => {
    try {
      setDirectory(await fetchDirectory());
      setDirectoryState("ready");
    } catch (err) {
      setDirectoryState(err instanceof Error && err.message === "FORBIDDEN" ? "denied" : "error");
    }
  };

  useEffect(() => {
    if (!canManageUsers) {
      setDirectoryState("denied");
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const users = await fetchDirectory();
        if (!cancelled) {
          setDirectory(users);
          setDirectoryState("ready");
        }
      } catch (err) {
        if (!cancelled) {
          setDirectoryState(
            err instanceof Error && err.message === "FORBIDDEN" ? "denied" : "error"
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canManageUsers]);

  /** POST /api/admin/users — the founding admin provisions every account here. */
  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setActionError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          name: formName,
          email: formEmail,
          department: formDepartment,
          password: formPassword,
          role: formRole,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(body.error ?? t.admin.createRejected);
        return;
      }
      setNotice(`${t.admin.accountCreated} ${body.data?.email ?? formEmail}`);
      setFormName("");
      setFormEmail("");
      setFormDepartment("");
      setFormPassword("");
      setFormRole("COMMERCIAL_AGENT");
      await refreshDirectory();
    } catch {
      setActionError(t.admin.networkCreate);
    } finally {
      setCreating(false);
    }
  };

  /** PATCH /api/admin/users/[id] — role change or activate/deactivate. */
  const patchUser = async (
    id: string,
    patch: Record<string, unknown>,
    successMessage: string
  ) => {
    setBusyId(id);
    setActionError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/users/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(patch),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(body.error ?? t.admin.updateRejected);
        return;
      }
      setNotice(successMessage);
      await refreshDirectory();
    } catch {
      setActionError(t.admin.networkUpdate);
    } finally {
      setBusyId(null);
    }
  };

  const samplePermissions = [
    "customers:view",
    "customers:create",
    "cases:create",
    "cases:transition_state",
    "qualification:run",
    "expert_requests:respond",
    "expert_notes:view_confidential",
    "bom:edit",
    "offers:approve",
    "audit:view",
    "admin:manage_users",
    "admin:system_config",
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <Settings className="w-5 h-5 text-blue-600" />
          {t.navigation.admin}
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          {t.admin.subtitle}
        </p>
      </div>

      {/* Provisioning banners (shared by create + row actions). */}
      {notice && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 p-3 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2"
        >
          <Check className="w-4 h-4 flex-shrink-0" /> {notice}
        </div>
      )}
      {actionError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-3 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 flex-shrink-0" /> {actionError}
        </div>
      )}

      {/* Create account — the founding admin provisions every account here. */}
      {canManageUsers && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs space-y-4">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-blue-600" aria-hidden="true" /> {t.admin.provisionTitle}
          </h3>
          <p className="text-[11px] text-slate-500">
            {t.admin.provisionHint}
          </p>

          <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="admin-create-name"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                {t.admin.labelFullName}
              </label>
              <input
                id="admin-create-name"
                type="text"
                required
                autoComplete="off"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                placeholder={t.admin.phName}
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
              />
            </div>

            <div>
              <label
                htmlFor="admin-create-email"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                {t.admin.labelEmail}
              </label>
              <input
                id="admin-create-email"
                type="email"
                required
                autoComplete="off"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                placeholder="name@company.com"
                value={formEmail}
                onChange={(e) => setFormEmail(e.target.value)}
              />
            </div>

            <div>
              <label
                htmlFor="admin-create-department"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                {t.admin.labelDepartment}
              </label>
              <input
                id="admin-create-department"
                type="text"
                required
                autoComplete="off"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                placeholder={t.admin.phDepartment}
                value={formDepartment}
                onChange={(e) => setFormDepartment(e.target.value)}
              />
            </div>

            <div>
              <label
                htmlFor="admin-create-role"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                {t.admin.labelRole}
              </label>
              <select
                id="admin-create-role"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                value={formRole}
                onChange={(e) => setFormRole(e.target.value as UserRole)}
              >
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {roleLabel(r)}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="admin-create-password"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                {t.admin.labelPassword}
              </label>
              <input
                id="admin-create-password"
                type="password"
                required
                minLength={12}
                autoComplete="new-password"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                placeholder={t.admin.phPassword}
                value={formPassword}
                onChange={(e) => setFormPassword(e.target.value)}
              />
            </div>

            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={creating}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold px-4 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 dark:focus:ring-offset-slate-900"
              >
                {creating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                {t.admin.createAccount}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* User Directory — live data from /api/admin/users (RBAC-enforced) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs space-y-4">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <Users className="w-4 h-4 text-blue-600" aria-hidden="true" /> {t.admin.directoryTitle}
          {directoryState === "ready" && directory && (
            <span className="text-slate-600 dark:text-slate-400 font-normal">({directory.length})</span>
          )}
        </h3>

        {directoryState === "loading" && (
          <div role="status" className="py-8 text-center text-xs text-slate-600 dark:text-slate-400 flex items-center justify-center gap-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> {t.admin.loading}
          </div>
        )}

        {directoryState === "denied" && (
          <div className="py-8 text-center space-y-1.5">
            <Lock className="w-4 h-4 mx-auto text-slate-300" aria-hidden="true" />
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {t.admin.deniedA} <code>admin:manage_users</code> {t.admin.deniedB}
            </p>
          </div>
        )}

        {directoryState === "error" && (
          <div
            role="alert"
            className="py-8 text-center text-xs text-rose-600 dark:text-rose-400 flex items-center justify-center gap-2"
          >
            <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" /> {t.admin.directoryError}
          </div>
        )}

        {directoryState === "ready" && (directory?.length ?? 0) === 0 && (
          <div className="py-8 text-center text-xs text-slate-600 dark:text-slate-400">{t.admin.emptyDirectory}</div>
        )}

        {directoryState === "ready" && directory && directory.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {directory.map((u) => {
              // Never offer self-service mutations on your own row: the API
              // also rejects them (self-lockout guard), this just avoids a
              // guaranteed error.
              const isSelf = currentUser !== null && u.id === currentUser.id;
              const busy = busyId === u.id;
              return (
                <div
                  key={u.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100">{u.name}</span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 shrink-0">
                      {tr(t.roles, u.role)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500">{u.email}</p>
                  <div className="flex items-center justify-between">
                    <p className="text-[10px] text-slate-600 dark:text-slate-400 font-semibold">{u.department}</p>
                    {!u.isActive && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                        {t.admin.inactive}
                      </span>
                    )}
                  </div>

                  {!isSelf && (
                    <div className="pt-2 mt-1 border-t border-slate-200 dark:border-slate-700 flex items-center gap-2">
                      <label htmlFor={`role-${u.id}`} className="sr-only">
                        {t.admin.roleFor} {u.name}
                      </label>
                      <select
                        id={`role-${u.id}`}
                        aria-label={`${t.admin.roleFor} ${u.name}`}
                        className="flex-1 min-w-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                        value={u.role}
                        disabled={busy}
                        onChange={(e) => {
                          const nextRole = e.target.value;
                          if (nextRole === u.role) return;
                          void patchUser(
                            u.id,
                            { role: nextRole },
                            `${t.admin.roleUpdated} ${u.email} → ${roleLabel(nextRole)}`
                          );
                        }}
                      >
                        {ALL_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {roleLabel(r)}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={busy}
                        aria-label={`${u.isActive ? t.admin.deactivate : t.admin.activate} ${u.email}`}
                        onClick={() =>
                          void patchUser(
                            u.id,
                            { isActive: !u.isActive },
                            `${u.email} ${u.isActive ? t.admin.deactivated : t.admin.activated}`
                          )
                        }
                        className={
                          u.isActive
                            ? "shrink-0 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-[11px] font-semibold px-2 py-1 disabled:opacity-60"
                            : "shrink-0 rounded-lg border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-[11px] font-semibold px-2 py-1 disabled:opacity-60"
                        }
                      >
                        {busy ? "…" : u.isActive ? t.admin.deactivate : t.admin.activate}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* RBAC Matrix */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs space-y-4">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <Shield className="w-4 h-4 text-purple-600" aria-hidden="true" /> {t.admin.matrixTitle}
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <caption className="sr-only">{t.admin.matrixTitle}</caption>
            <thead className="bg-slate-50 dark:bg-slate-800 border-b text-slate-500 font-semibold uppercase">
              <tr>
                <th scope="col" className="py-2.5 px-3">{t.admin.colPermission}</th>
                {ALL_ROLES.map((r) => (
                  <th key={r} scope="col" className="py-2.5 px-2 text-center text-[10px]">
                    {roleLabel(r)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono text-[11px]">
              {samplePermissions.map((perm) => (
                <tr key={perm} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <td className="py-2 px-3 font-semibold text-slate-800 dark:text-slate-200">{perm}</td>
                  {ALL_ROLES.map((r) => {
                    const has = (ROLE_PERMISSIONS[r] || []).includes(perm as any);
                    return (
                      <td key={r} className="py-2 px-2 text-center">
                        {has ? (
                          <span className="inline-flex p-1 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                            <Check className="w-3 h-3" aria-hidden="true" />
                          </span>
                        ) : (
                          <span className="text-slate-300 dark:text-slate-700">-</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
