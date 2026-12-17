"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Contact, Customer, Site, SolutionCase } from "@/core/domain/types";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useI18n, tr } from "@/lib/i18n/context";
import { useAuth } from "@/lib/auth/auth-context";
import { apiGet, apiSend, ApiError } from "@/lib/api/client";
import { formatDate } from "@/lib/utils";
import {
  ArrowLeft,
  Building2,
  Users,
  Phone,
  Mail,
  MapPin,
  FolderKanban,
  PlusCircle,
  Plus,
  AlertCircle,
  Loader2,
  UserCheck,
  Check
} from "lucide-react";

/** Detail payload returned by GET /api/customers/[id]. */
type CustomerDetail = Customer & { contacts: Contact[]; sites: Site[] };

const BUILDING_TYPES = [
  "OFFICE_HQ",
  "BRANCH_OFFICE",
  "WAREHOUSE",
  "RETAIL_STORE",
  "DATA_CENTER"
] as const;

export default function CustomerDetailPage() {
  const params = useParams();
  const customerId = params?.id as string;
  const { t, language } = useI18n();
  const { hasPermission } = useAuth();

  const [customer, setCustomer] = useState<CustomerDetail | null>(null);
  const [cases, setCases] = useState<SolutionCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Add Contact modal state
  const [showAddContact, setShowAddContact] = useState(false);
  const [savingContact, setSavingContact] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);
  const [contactForm, setContactForm] = useState({
    name: "",
    email: "",
    phone: "",
    position: "",
    isPrimary: false
  });

  // Add Site modal state
  const [showAddSite, setShowAddSite] = useState(false);
  const [savingSite, setSavingSite] = useState(false);
  const [siteError, setSiteError] = useState<string | null>(null);
  const [siteForm, setSiteForm] = useState({
    siteName: "",
    address: "",
    postalCode: "",
    city: "",
    country: "France",
    buildingType: "OFFICE_HQ" as (typeof BUILDING_TYPES)[number],
    floorsCount: 1,
    areaSquareMeters: 500,
    totalStaffCount: 25
  });

  const canCreateCase = hasPermission("cases:create");
  const canUpdateCustomer = hasPermission("customers:update");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setNotFound(false);
    try {
      const res = await apiGet<{ data: CustomerDetail }>(`/api/customers/${customerId}`);
      setCustomer(res.data);
      // Cases are a separate, independently-scoped call: a caller who can see
      // the account may still only see their own cases here.
      try {
        const casesRes = await apiGet<{ data: SolutionCase[] }>(
          `/api/cases?customerId=${encodeURIComponent(customerId)}`
        );
        setCases(casesRes.data || []);
      } catch {
        setCases([]);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setNotFound(true);
      } else {
        setLoadError(err instanceof ApiError ? err.message : t.customerDetail.loadError);
      }
    } finally {
      setLoading(false);
    }
    // `t` is a stable dictionary object per language.
  }, [customerId, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingContact(true);
    setContactError(null);
    setNotice(null);
    try {
      await apiSend(`/api/customers/${customerId}/contacts`, "POST", contactForm);
      setShowAddContact(false);
      setContactForm({ name: "", email: "", phone: "", position: "", isPrimary: false });
      setNotice(t.customerDetail.contactAdded);
      await load();
    } catch (err) {
      setContactError(err instanceof ApiError ? err.message : t.customerDetail.contactError);
    } finally {
      setSavingContact(false);
    }
  };

  const handleAddSite = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSite(true);
    setSiteError(null);
    setNotice(null);
    try {
      await apiSend(`/api/customers/${customerId}/sites`, "POST", {
        ...siteForm,
        floorsCount: Number(siteForm.floorsCount),
        areaSquareMeters: Number(siteForm.areaSquareMeters),
        totalStaffCount: Number(siteForm.totalStaffCount),
        areas: {
          smallOfficesCount: 4,
          corridorsLinearMeters: 40,
          meetingRoomsCount: 2,
          largeOpenSpacesCount: 1
        }
      });
      setShowAddSite(false);
      setSiteForm({
        siteName: "",
        address: "",
        postalCode: "",
        city: "",
        country: "France",
        buildingType: "OFFICE_HQ",
        floorsCount: 1,
        areaSquareMeters: 500,
        totalStaffCount: 25
      });
      setNotice(t.customerDetail.siteAdded);
      await load();
    } catch (err) {
      setSiteError(err instanceof ApiError ? err.message : t.customerDetail.siteError);
    } finally {
      setSavingSite(false);
    }
  };

  const field = "text-xs text-slate-600 dark:text-slate-400";
  const inputCls =
    "w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500";
  const labelCls = "block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1";
  const cardTitle =
    "text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-2";

  if (loading) {
    return (
      <div
        role="status"
        className="max-w-6xl mx-auto py-16 flex items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400"
      >
        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> {t.common.loading}
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="max-w-2xl mx-auto py-16 text-center space-y-4">
        <Building2 className="w-8 h-8 text-slate-600 dark:text-slate-400 mx-auto" aria-hidden="true" />
        <p className="text-sm text-slate-600 dark:text-slate-300">{t.customerDetail.notFound}</p>
        <ButtonLink href="/customers" variant="outline" size="sm">
          <ArrowLeft className="w-4 h-4" aria-hidden="true" /> {t.customerDetail.backToList}
        </ButtonLink>
      </div>
    );
  }

  if (loadError || !customer) {
    return (
      <div className="max-w-2xl mx-auto py-16 text-center space-y-4">
        <div role="alert" className="text-sm text-rose-600 dark:text-rose-400 flex items-center justify-center gap-2">
          <AlertCircle className="w-5 h-5" aria-hidden="true" />
          <span>{loadError ?? t.customerDetail.loadError}</span>
        </div>
        <div className="flex items-center justify-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void load()}>
            {t.common.retry}
          </Button>
          <ButtonLink href="/customers" variant="ghost" size="sm">
            <ArrowLeft className="w-4 h-4" aria-hidden="true" /> {t.customerDetail.backToList}
          </ButtonLink>
        </div>
      </div>
    );
  }

  const contacts: Array<Pick<Contact, "name" | "email" | "phone" | "position" | "isPrimary"> & { id?: string }> =
    customer.contacts?.length
      ? customer.contacts
      : [{ ...customer.primaryContact, isPrimary: true }];

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div className="space-y-1.5">
          <Link
            href="/customers"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" /> {t.customerDetail.backToList}
          </Link>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-2 flex-wrap">
            <Building2 className="w-5 h-5 text-blue-600 shrink-0" aria-hidden="true" />
            {customer.companyName}
            <Badge variant="info">{tr(t.segments, customer.industrySegment)}</Badge>
          </h1>
          <p className={`font-mono ${field}`}>
            {t.customers.sirenVat}: {customer.sirenOrVat} • {t.customers.accountId}: {customer.id}
          </p>
        </div>
        {canCreateCase && (
          <ButtonLink
            href={`/cases/new?customerId=${encodeURIComponent(customer.id)}`}
            variant="telecom"
            size="md"
          >
            <PlusCircle className="w-4 h-4" aria-hidden="true" /> {t.customerDetail.newCase}
          </ButtonLink>
        )}
      </div>

      {notice && (
        <div
          role="status"
          className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 p-3 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2"
        >
          <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {loadError && (
        <div role="alert" className="rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 p-3 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{loadError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Account information */}
        <section className="lg:col-span-1 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
          <h2 className={`${cardTitle} mb-3`}>
            <Building2 className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
            {t.customerDetail.accountInfo}
          </h2>
          <dl className="space-y-2.5 text-xs">
            <div>
              <dt className="text-slate-500 dark:text-slate-400">{t.customers.companyName}</dt>
              <dd className="font-semibold text-slate-800 dark:text-slate-200">{customer.companyName}</dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">{t.customers.sirenVat}</dt>
              <dd className="font-mono font-semibold text-slate-800 dark:text-slate-200">{customer.sirenOrVat}</dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">{t.customers.segment}</dt>
              <dd className="font-semibold text-slate-800 dark:text-slate-200">
                {tr(t.segments, customer.industrySegment)}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">{t.customerDetail.accountManager}</dt>
              <dd className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                {customer.accountManagerName}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">{t.customerDetail.registeredOn}</dt>
              <dd className={field}>{formatDate(customer.createdAt, language)}</dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">{t.customerDetail.lastUpdated}</dt>
              <dd className={field}>{formatDate(customer.updatedAt, language)}</dd>
            </div>
          </dl>
        </section>

        {/* Contacts */}
        <section className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className={cardTitle}>
              <Users className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
              {t.customerDetail.contactsTitle}
            </h2>
            {canUpdateCustomer && (
              <Button variant="outline" size="sm" onClick={() => { setContactError(null); setShowAddContact(true); }}>
                <Plus className="w-3.5 h-3.5" aria-hidden="true" /> {t.customerDetail.addContact}
              </Button>
            )}
          </div>
          {contacts.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.customerDetail.noContacts}</p>
          ) : (
            <ul className="space-y-2">
              {contacts.map((c, idx) => (
                <li
                  key={c.id ?? idx}
                  className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      {c.name}
                      {c.isPrimary && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300">
                          {t.customerDetail.primaryBadge}
                        </span>
                      )}
                    </p>
                    <p className={`text-[11px] ${field}`}>{c.position}</p>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-4">
                    <a
                      href={`mailto:${c.email}`}
                      className="inline-flex items-center gap-1.5 text-[11px] text-blue-600 hover:text-blue-700 font-medium"
                    >
                      <Mail className="w-3.5 h-3.5" aria-hidden="true" /> {c.email}
                    </a>
                    <a
                      href={`tel:${c.phone}`}
                      className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 font-medium"
                    >
                      <Phone className="w-3.5 h-3.5" aria-hidden="true" /> {c.phone}
                    </a>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Sites */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className={cardTitle}>
            <MapPin className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
            {t.customerDetail.sitesTitle}
            {customer.sites.length > 0 && (
              <span className="text-slate-500 dark:text-slate-400 font-normal">({customer.sites.length})</span>
            )}
          </h2>
          {canUpdateCustomer && (
            <Button variant="outline" size="sm" onClick={() => { setSiteError(null); setShowAddSite(true); }}>
              <Plus className="w-3.5 h-3.5" aria-hidden="true" /> {t.customerDetail.addSite}
            </Button>
          )}
        </div>
        {customer.sites.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.customerDetail.noSites}</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {customer.sites.map((site) => (
              <div
                key={site.id}
                className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3.5 space-y-1.5"
              >
                <p className="text-xs font-bold text-slate-900 dark:text-slate-100">{site.siteName}</p>
                <p className={`text-[11px] flex items-start gap-1.5 ${field}`}>
                  <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                  <span>
                    {site.address}, {site.postalCode} {site.city}, {site.country}
                  </span>
                </p>
                <p className={`text-[11px] ${field}`}>
                  {tr(t.buildingTypes, site.buildingType)} • {site.floorsCount}{" "}
                  {t.customerDetail.floorsUnit} • {site.areaSquareMeters} {t.customerDetail.areaUnit}
                </p>
                <p className={`text-[11px] font-semibold ${field}`}>
                  {site.totalStaffCount} {t.customerDetail.staffUnit}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Cases */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
        <h2 className={`${cardTitle} mb-3`}>
          <FolderKanban className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
          {t.customerDetail.casesTitle}
          {cases.length > 0 && <span className="text-slate-500 dark:text-slate-400 font-normal">({cases.length})</span>}
        </h2>
        {cases.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.customerDetail.noCases}</p>
        ) : (
          <ul className="space-y-2">
            {cases.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/cases/${c.id}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3.5 hover:border-blue-300 dark:hover:border-blue-800 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {c.title}
                    </p>
                    <p className={`font-mono text-[11px] ${field}`}>
                      {c.caseNumber} • {formatDate(c.createdAt, language)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge status={c.lifecycleState}>{tr(t.statuses, c.lifecycleState)}</Badge>
                    <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                      {t.customerDetail.viewCase}
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Add Contact Modal */}
      <Modal
        isOpen={showAddContact}
        onClose={() => setShowAddContact(false)}
        title={t.customerDetail.addContact}
        maxWidth="md"
      >
        <form onSubmit={handleAddContact} className="space-y-4">
          {contactError && (
            <div role="alert" className="rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 p-3 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{contactError}</span>
            </div>
          )}
          <div>
            <label htmlFor="detail-contact-name" className={labelCls}>{t.customerDetail.contactName}</label>
            <input
              id="detail-contact-name"
              required
              className={inputCls}
              value={contactForm.name}
              onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
            />
          </div>
          <div>
            <label htmlFor="detail-contact-email" className={labelCls}>{t.customerDetail.contactEmail}</label>
            <input
              id="detail-contact-email"
              type="email"
              required
              className={inputCls}
              value={contactForm.email}
              onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="detail-contact-phone" className={labelCls}>{t.customerDetail.contactPhone}</label>
              <input
                id="detail-contact-phone"
                required
                className={inputCls}
                value={contactForm.phone}
                onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="detail-contact-pos" className={labelCls}>{t.customerDetail.contactPosition}</label>
              <input
                id="detail-contact-pos"
                required
                className={inputCls}
                value={contactForm.position}
                onChange={(e) => setContactForm({ ...contactForm, position: e.target.value })}
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={contactForm.isPrimary}
              onChange={(e) => setContactForm({ ...contactForm, isPrimary: e.target.checked })}
            />
            <span>{t.customerDetail.setPrimary}</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setShowAddContact(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={savingContact}>
              {savingContact ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Plus className="w-4 h-4" aria-hidden="true" />}
              {t.customerDetail.saveContact}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add Site Modal */}
      <Modal
        isOpen={showAddSite}
        onClose={() => setShowAddSite(false)}
        title={t.customerDetail.addSite}
        maxWidth="lg"
      >
        <form onSubmit={handleAddSite} className="space-y-4">
          {siteError && (
            <div role="alert" className="rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 p-3 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{siteError}</span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="detail-site-name" className={labelCls}>{t.customerDetail.siteName}</label>
              <input
                id="detail-site-name"
                required
                className={inputCls}
                value={siteForm.siteName}
                onChange={(e) => setSiteForm({ ...siteForm, siteName: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="detail-site-type" className={labelCls}>{t.customerDetail.buildingType}</label>
              <select
                id="detail-site-type"
                className={inputCls}
                value={siteForm.buildingType}
                onChange={(e) =>
                  setSiteForm({ ...siteForm, buildingType: e.target.value as (typeof BUILDING_TYPES)[number] })
                }
              >
                {BUILDING_TYPES.map((bt) => (
                  <option key={bt} value={bt}>
                    {tr(t.buildingTypes, bt)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="detail-site-address" className={labelCls}>{t.customerDetail.address}</label>
            <input
              id="detail-site-address"
              required
              className={inputCls}
              value={siteForm.address}
              onChange={(e) => setSiteForm({ ...siteForm, address: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="detail-site-zip" className={labelCls}>{t.customerDetail.postalCode}</label>
              <input
                id="detail-site-zip"
                required
                className={inputCls}
                value={siteForm.postalCode}
                onChange={(e) => setSiteForm({ ...siteForm, postalCode: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="detail-site-city" className={labelCls}>{t.customerDetail.city}</label>
              <input
                id="detail-site-city"
                required
                className={inputCls}
                value={siteForm.city}
                onChange={(e) => setSiteForm({ ...siteForm, city: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="detail-site-country" className={labelCls}>{t.customerDetail.country}</label>
              <input
                id="detail-site-country"
                required
                className={inputCls}
                value={siteForm.country}
                onChange={(e) => setSiteForm({ ...siteForm, country: e.target.value })}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="detail-site-floors" className={labelCls}>{t.customerDetail.floorsCount}</label>
              <input
                id="detail-site-floors"
                type="number"
                min={1}
                required
                className={inputCls}
                value={siteForm.floorsCount}
                onChange={(e) => setSiteForm({ ...siteForm, floorsCount: Number(e.target.value) })}
              />
            </div>
            <div>
              <label htmlFor="detail-site-area" className={labelCls}>{t.customerDetail.areaSquareMeters}</label>
              <input
                id="detail-site-area"
                type="number"
                min={1}
                required
                className={inputCls}
                value={siteForm.areaSquareMeters}
                onChange={(e) => setSiteForm({ ...siteForm, areaSquareMeters: Number(e.target.value) })}
              />
            </div>
            <div>
              <label htmlFor="detail-site-staff" className={labelCls}>{t.customerDetail.totalStaffCount}</label>
              <input
                id="detail-site-staff"
                type="number"
                min={1}
                required
                className={inputCls}
                value={siteForm.totalStaffCount}
                onChange={(e) => setSiteForm({ ...siteForm, totalStaffCount: Number(e.target.value) })}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setShowAddSite(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={savingSite}>
              {savingSite ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Plus className="w-4 h-4" aria-hidden="true" />}
              {t.customerDetail.saveSite}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
