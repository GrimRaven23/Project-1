"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useI18n, tr } from "@/lib/i18n/context";
import { useAuth } from "@/lib/auth/auth-context";
import { apiGet, apiSend, ApiError } from "@/lib/api/client";
import { Customer } from "@/core/domain/types";
import { Button } from "@/components/ui/button";
import {
  Users,
  Building2,
  Phone,
  Mail,
  MapPin,
  Plus,
  X,
  Search,
  AlertCircle,
  Loader2,
  ChevronRight
} from "lucide-react";

const SEGMENTS = ["SMB", "PME", "PMI", "ENTERPRISE", "PUBLIC_SECTOR"] as const;

export default function CustomersPage() {
  const { t } = useI18n();
  const { hasPermission } = useAuth();

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [form, setForm] = useState({
    companyName: "",
    sirenOrVat: "",
    industrySegment: "PME" as (typeof SEGMENTS)[number],
    contactName: "",
    contactEmail: "",
    contactPhone: "",
    contactPosition: ""
  });

  const canCreate = hasPermission("customers:create");

  // WCAG 2.1.1: the dialog closes on Escape like every standard modal.
  useEffect(() => {
    if (!showCreate) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowCreate(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showCreate]);

  const loadCustomers = useCallback(async (query: string) => {
    setLoading(true);
    setError(null);
    try {
      const qs = query ? `?search=${encodeURIComponent(query)}` : "";
      const res = await apiGet<{ data: Customer[] }>(`/api/customers${qs}`);
      setCustomers(res.data || []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.customers.loadError);
    } finally {
      setLoading(false);
    }
    // `t` is a stable dictionary object per language — reload only when the
    // language actually changes (or on mount).
  }, [t]);

  useEffect(() => {
    const handle = setTimeout(() => void loadCustomers(search), 250);
    return () => clearTimeout(handle);
  }, [search, loadCustomers]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setCreateError(null);
    try {
      await apiSend("/api/customers", "POST", {
        companyName: form.companyName,
        sirenOrVat: form.sirenOrVat,
        industrySegment: form.industrySegment,
        primaryContact: {
          name: form.contactName,
          email: form.contactEmail,
          phone: form.contactPhone,
          position: form.contactPosition
        }
      });
      setShowCreate(false);
      setForm({
        companyName: "",
        sirenOrVat: "",
        industrySegment: "PME",
        contactName: "",
        contactEmail: "",
        contactPhone: "",
        contactPosition: ""
      });
      await loadCustomers(search);
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : t.customers.createError);
    } finally {
      setCreating(false);
    }
  };

  const field =
    "w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500";
  const label = "block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1";

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Users className="w-5 h-5 text-blue-600" aria-hidden="true" />
            {t.navigation.customers}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {t.customers.subtitle}
          </p>
        </div>
        {canCreate && (
          <Button variant="primary" size="sm" onClick={() => setShowCreate(true)}>
            <Plus className="w-4 h-4" aria-hidden="true" /> {t.customers.newCustomer}
          </Button>
        )}
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-600 dark:text-slate-400" aria-hidden="true" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t.customers.searchPlaceholder}
          aria-label={t.customers.searchPlaceholder}
          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-4 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
        />
      </div>

      {error && (
        <div role="alert" className="rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 p-4 text-sm text-rose-700 dark:text-rose-300 flex items-center gap-3">
          <AlertCircle className="w-5 h-5 flex-shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div role="status" className="py-16 flex items-center justify-center gap-2 text-sm text-slate-600 dark:text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> {t.customers.loading}
        </div>
      ) : customers.length === 0 ? (
        <div className="py-16 text-center text-sm text-slate-600 dark:text-slate-400 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl">
          {search ? t.customers.emptySearch : t.customers.empty}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {customers.map((c) => (
            <Link
              key={c.id}
              href={`/customers/${c.id}`}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs space-y-4 block hover:shadow-md hover:border-blue-300 dark:hover:border-blue-800 transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-[10px] font-mono font-bold bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 px-2 py-0.5 rounded">
                    {tr(t.segments, c.industrySegment)}
                  </span>
                  <span className="text-[11px] font-mono text-slate-600 dark:text-slate-400">{c.sirenOrVat}</span>
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{c.companyName}</h3>
                <p className="text-xs text-slate-500 mt-0.5">{t.customers.commercialOwner}: {c.accountManagerName}</p>
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-xl border border-slate-100 dark:border-slate-800 space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                <p className="font-bold text-slate-900 dark:text-slate-100">{c.primaryContact?.name}</p>
                <p className="text-[11px] text-slate-500">{c.primaryContact?.position}</p>
                <div className="flex items-center gap-2 pt-1">
                  <Mail className="w-3.5 h-3.5 text-blue-500" aria-hidden="true" />
                  <span className="truncate">{c.primaryContact?.email}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Phone className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                  <span>{c.primaryContact?.phone}</span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                <span className="flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5" aria-hidden="true" /> {t.customers.accountId}: <span className="font-mono">{c.id}</span>
                </span>
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </div>
            </Link>
          ))}
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-customer-title"
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 id="create-customer-title" className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {t.customers.createTitle}
              </h2>
              <button
                onClick={() => setShowCreate(false)}
                aria-label={t.common.close}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="p-6 space-y-4">
              {createError && (
                <div role="alert" className="rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 p-3 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                  <span>{createError}</span>
                </div>
              )}

              <div>
                <label htmlFor="cust-company" className={label}>{t.customers.companyName} *</label>
                <input
                  id="cust-company"
                  required
                  className={field}
                  value={form.companyName}
                  onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                  placeholder="AeroTech Solutions"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="cust-vat" className={label}>{t.customers.sirenVat} *</label>
                  <input
                    id="cust-vat"
                    required
                    className={field}
                    value={form.sirenOrVat}
                    onChange={(e) => setForm({ ...form, sirenOrVat: e.target.value })}
                    placeholder="FR12345678901"
                  />
                </div>
                <div>
                  <label htmlFor="cust-segment" className={label}>{t.customers.segment}</label>
                  <select
                    id="cust-segment"
                    className={field}
                    value={form.industrySegment}
                    onChange={(e) =>
                      setForm({ ...form, industrySegment: e.target.value as (typeof SEGMENTS)[number] })
                    }
                  >
                    {SEGMENTS.map((s) => (
                      <option key={s} value={s}>
                        {tr(t.segments, s)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <fieldset className="pt-2 border-t border-slate-200 dark:border-slate-800">
                <legend className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-3">
                  {t.customers.primaryContactTitle} *
                </legend>
                <div className="space-y-3">
                  <div>
                    <label htmlFor="cust-contact-name" className="sr-only">{t.customers.contactFullName}</label>
                    <input
                      id="cust-contact-name"
                      required
                      className={field}
                      value={form.contactName}
                      onChange={(e) => setForm({ ...form, contactName: e.target.value })}
                      placeholder={t.customers.contactFullName}
                    />
                  </div>
                  <div>
                    <label htmlFor="cust-contact-email" className="sr-only">{t.customers.contactEmail}</label>
                    <input
                      id="cust-contact-email"
                      required
                      type="email"
                      className={field}
                      value={form.contactEmail}
                      onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
                      placeholder="name@company.com"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="cust-contact-phone" className="sr-only">{t.customers.contactPhone}</label>
                      <input
                        id="cust-contact-phone"
                        required
                        className={field}
                        value={form.contactPhone}
                        onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
                        placeholder="+33 1 23 45 67 89"
                      />
                    </div>
                    <div>
                      <label htmlFor="cust-contact-position" className="sr-only">{t.customers.contactPosition}</label>
                      <input
                        id="cust-contact-position"
                        required
                        className={field}
                        value={form.contactPosition}
                        onChange={(e) => setForm({ ...form, contactPosition: e.target.value })}
                        placeholder="DSI / CTO"
                      />
                    </div>
                  </div>
                </div>
              </fieldset>

              <div className="flex justify-end gap-2 pt-4">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowCreate(false)}>
                  {t.common.cancel}
                </Button>
                <Button type="submit" variant="primary" size="sm" disabled={creating}>
                  {creating ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Plus className="w-4 h-4" aria-hidden="true" />}
                  {t.customers.createCustomer}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
