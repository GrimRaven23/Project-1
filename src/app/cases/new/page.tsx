"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Customer, Site } from "@/core/domain/types";
import { Button, ButtonLink } from "@/components/ui/button";
import { useAuth } from "@/lib/auth/auth-context";
import { useI18n, tr } from "@/lib/i18n/context";
import { apiGet, apiSend, ApiError } from "@/lib/api/client";
import {
  ArrowLeft,
  Plus,
  PlusCircle,
  Check,
  Loader2,
  AlertCircle,
  Building2,
  MapPin,
  Info,
  Users
} from "lucide-react";

const PRIORITIES = ["LOW", "NORMAL", "HIGH", "URGENT"] as const;
const CLASSIFICATIONS = ["PUBLIC", "INTERNAL", "CUSTOMER_CONFIDENTIAL", "RESTRICTED"] as const;
const SEGMENTS = ["SMB", "PME", "PMI", "ENTERPRISE", "PUBLIC_SECTOR"] as const;

const TELEPHONY_CATEGORIES = ["BASIC", "STANDARD", "PREMIUM", "MIXED"] as const;
const TELEPHONY_ACTIONS = ["RENEW", "MIGRATE_CLOUD", "EXPAND", "REPLACE_ALL"] as const;
const INTERNET_STATUSES = [
  "NO_LINK",
  "COPPER_ADSL_VDSL",
  "SHARED_FTTH",
  "DEDICATED_FTTO",
  "MULTI_LINK"
] as const;
const TELEPHONY_FEATURES = [
  "CALL_RECORDING",
  "IVR_AUTO_ATTENDANT",
  "TEAMS_INTEGRATION",
  "MOBILE_APP"
] as const;
const WIFI_FEATURES = [
  "WIFI_6",
  "CAPTIVE_PORTAL",
  "CODE_SMS_AUTH",
  "VLAN_SEGREGATION",
  "HEATMAP_SURVEY"
] as const;
const SECURITY_CAPS = [
  "ANTIVIRUS_IPS",
  "SSL_DEEP_INSPECTION",
  "APPLICATION_CONTROL",
  "IPSEC_VPN",
  "WEB_FILTERING"
] as const;
const DOMAINS = [
  "TELEPHONY",
  "NETWORK_SDWAN",
  "WIFI",
  "CYBERSECURITY_FIREWALL",
  "SOLUTIONS_ARCHITECT"
] as const;
const OFFER_TERMS = [24, 36, 48, 60] as const;

type CustomerSource = "new" | "existing" | "ready";

/**
 * Customer-first case creation wizard.
 *
 * ONE page, ONE <form>, four numbered sections — so the browser's native
 * `required` validation gates the whole journey with a single submit:
 *
 *   1. WHO is the customer — creating a new account inline is the FIRST
 *      option (no navigation to /customers), existing accounts are a pick
 *      away, and `?customerId=` deep-links preselect them;
 *   2. case details + the grouped qualification questionnaire;
 *   3. optional expert flag — the escalation notifies the domain specialists
 *      the moment the case exists;
 *   4. optional offer draft — totals are computed server-side from the BOM.
 *
 * Submission is retry-safe: every step records what already succeeded
 * (createdCustomerId → createdCaseId → expertDone → offerDone), so a failure
 * in step 3 or 4 never duplicates the customer or the case — the banner
 * offers the workspace link and a re-submit retries only the failed calls.
 */
export default function NewCasePage() {
  const router = useRouter();
  const { t } = useI18n();
  const { hasPermission } = useAuth();

  // --- step 1: customer --------------------------------------------------
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [source, setSource] = useState<CustomerSource>("new");
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [createdCustomerId, setCreatedCustomerId] = useState("");
  const [createdCustomerName, setCreatedCustomerName] = useState("");

  // Inline "new customer" form — mirrors POST /api/customers exactly.
  const [custCompany, setCustCompany] = useState("");
  const [custVat, setCustVat] = useState("");
  const [custSegment, setCustSegment] = useState<(typeof SEGMENTS)[number]>("PME");
  const [custContactName, setCustContactName] = useState("");
  const [custContactEmail, setCustContactEmail] = useState("");
  const [custContactPhone, setCustContactPhone] = useState("");
  const [custContactPosition, setCustContactPosition] = useState("");
  const [custCreating, setCustCreating] = useState(false);
  const [custError, setCustError] = useState<string | null>(null);

  // --- step 2: case + questionnaire --------------------------------------
  const [sites, setSites] = useState<Site[]>([]);
  const [caseTitle, setCaseTitle] = useState("");
  const [priority, setPriority] = useState<(typeof PRIORITIES)[number]>("NORMAL");
  const [classification, setClassification] = useState<(typeof CLASSIFICATIONS)[number]>(
    "CUSTOMER_CONFIDENTIAL"
  );
  const [selectedSiteIds, setSelectedSiteIds] = useState<string[]>([]);

  // Telephony
  const [telephonyEndpoints, setTelephonyEndpoints] = useState(10);
  const [telephonyCategory, setTelephonyCategory] = useState<
    (typeof TELEPHONY_CATEGORIES)[number]
  >("STANDARD");
  const [bdExecutive, setBdExecutive] = useState(0);
  const [bdStandard, setBdStandard] = useState(10);
  const [bdReception, setBdReception] = useState(0);
  const [bdSoftphone, setBdSoftphone] = useState(0);
  const [hasLegacyIsdn, setHasLegacyIsdn] = useState(false);
  const [hasExistingSipTrunk, setHasExistingSipTrunk] = useState(true);
  const [telephonyFeatures, setTelephonyFeatures] = useState<string[]>([]);
  const [telephonyAction, setTelephonyAction] = useState<(typeof TELEPHONY_ACTIONS)[number]>(
    "RENEW"
  );

  // Internet & WAN
  const [internetStatus, setInternetStatus] = useState<(typeof INTERNET_STATUSES)[number]>(
    "SHARED_FTTH"
  );
  const [existingDown, setExistingDown] = useState(0);
  const [existingUp, setExistingUp] = useState(0);
  const [desiredDown, setDesiredDown] = useState(500);
  const [desiredUp, setDesiredUp] = useState(500);
  const [isSymmetrical, setIsSymmetrical] = useState(false);
  const [sdWan, setSdWan] = useState(false);

  // SLA & resilience
  const [gtrHours, setGtrHours] = useState<4 | 8 | 24 | 48>(24);
  const [cellularBackup, setCellularBackup] = useState(false);

  // Wi-Fi
  const [wifiCoverage, setWifiCoverage] = useState(false);
  const [wifiFeatures, setWifiFeatures] = useState<string[]>([]);
  const [wifiOutdoor, setWifiOutdoor] = useState(false);

  // Security & firewall
  const [hasFirewall, setHasFirewall] = useState(false);
  const [firewallModel, setFirewallModel] = useState("");
  const [firewallAge, setFirewallAge] = useState(0);
  const [firewallLicenseValid, setFirewallLicenseValid] = useState(false);
  const [securityCaps, setSecurityCaps] = useState<string[]>([]);
  const [vpnUsers, setVpnUsers] = useState(0);
  const [guestPortal, setGuestPortal] = useState(false);
  const [compliance, setCompliance] = useState("");

  // --- step 3: expert flag ------------------------------------------------
  const [expertNeeded, setExpertNeeded] = useState(false);
  const [expertDomain, setExpertDomain] = useState<(typeof DOMAINS)[number]>("TELEPHONY");
  const [expertTitle, setExpertTitle] = useState("");
  const [expertDetail, setExpertDetail] = useState("");
  const [expertPriority, setExpertPriority] = useState<(typeof PRIORITIES)[number]>("HIGH");

  // --- step 4: offer draft ------------------------------------------------
  const [offerWanted, setOfferWanted] = useState(false);
  const [offerTitle, setOfferTitle] = useState("");
  const [offerSummary, setOfferSummary] = useState("");
  const [offerAssumptions, setOfferAssumptions] = useState("");
  const [offerTerm, setOfferTerm] = useState<(typeof OFFER_TERMS)[number]>(36);

  // --- orchestration ------------------------------------------------------
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdCaseId, setCreatedCaseId] = useState("");
  const [postFailures, setPostFailures] = useState<string[]>([]);
  const [expertDone, setExpertDone] = useState(false);
  const [offerDone, setOfferDone] = useState(false);

  const canCreate = hasPermission("cases:create");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiGet<{ data: Customer[] }>("/api/customers");
        if (cancelled) return;
        setCustomers(res.data || []);
        // Deep link from the customer detail page: /cases/new?customerId=…
        const preset =
          typeof window !== "undefined"
            ? new URLSearchParams(window.location.search).get("customerId")
            : null;
        if (preset && res.data?.some((c) => c.id === preset)) {
          setSource("existing");
          setSelectedCustomerId(preset);
        }
      } catch (err) {
        if (!cancelled)
          setLoadError(err instanceof ApiError ? err.message : t.caseNew.loadCustomersError);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [t.caseNew.loadCustomersError]);

  const loadSites = useCallback(async (customerId: string) => {
    if (!customerId) {
      setSites([]);
      setSelectedSiteIds([]);
      return;
    }
    try {
      const res = await apiGet<{ data: Site[] }>(`/api/customers/${customerId}/sites`);
      setSites(res.data || []);
      setSelectedSiteIds([]);
    } catch {
      setSites([]);
      setSelectedSiteIds([]);
    }
  }, []);

  useEffect(() => {
    void loadSites(source === "existing" ? selectedCustomerId : createdCustomerId);
  }, [source, selectedCustomerId, createdCustomerId, loadSites]);

  const toggleSite = (id: string) => {
    setSelectedSiteIds((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]
    );
  };

  const toggleValue = (value: string, values: string[], set: (v: string[]) => void) => {
    set(values.includes(value) ? values.filter((v) => v !== value) : [...values, value]);
  };

  /**
   * Partial HTML5 validation: the inline customer inputs live in the SAME
   * form as everything else, so the native submit validation would gate the
   * whole page. The "create & continue" button validates just its own fields
   * first (checkValidity + reportValidity) instead of submitting.
   */
  const validateCustomerFields = (): boolean => {
    const ids = [
      "cust-company",
      "cust-vat",
      "cust-contact-name",
      "cust-contact-email",
      "cust-contact-phone",
      "cust-contact-position"
    ];
    for (const id of ids) {
      const el = document.getElementById(id) as HTMLInputElement | null;
      if (el && !el.checkValidity()) {
        el.reportValidity();
        el.focus();
        return false;
      }
    }
    return true;
  };

  const customerPayload = () => ({
    companyName: custCompany.trim(),
    sirenOrVat: custVat.trim(),
    industrySegment: custSegment,
    primaryContact: {
      name: custContactName.trim(),
      email: custContactEmail.trim(),
      phone: custContactPhone.trim(),
      position: custContactPosition.trim()
    }
  });

  /** Creates the inline customer and marks step 1 as satisfied. */
  const createCustomerNow = async (): Promise<string | null> => {
    if (!validateCustomerFields()) return null;
    setCustCreating(true);
    setCustError(null);
    try {
      const res = await apiSend<{ data: { id: string; companyName: string } }>(
        "/api/customers",
        "POST",
        customerPayload()
      );
      setCreatedCustomerId(res.data.id);
      setCreatedCustomerName(res.data.companyName);
      setSelectedCustomerId(res.data.id);
      setSource("ready");
      return res.data.id;
    } catch (err) {
      setCustError(err instanceof ApiError ? err.message : t.customers.createError);
      return null;
    } finally {
      setCustCreating(false);
    }
  };

  const handleCreateAndContinue = async () => {
    await createCustomerNow();
  };

  const changeCustomer = () => {
    if (createdCaseId) return; // the case is bound to this customer
    setSource("new");
    setCreatedCustomerId("");
    setCreatedCustomerName("");
    setSelectedCustomerId("");
    setCustError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError(null);
    setPostFailures([]);

    try {
      // --- step 1: customer (idempotent across retries) -------------------
      let customerId = source === "existing" ? selectedCustomerId : createdCustomerId;
      if (!customerId) {
        if (source === "existing") {
          setSubmitError(t.caseNew.chooseCustomerFirst);
          setSubmitting(false);
          return;
        }
        const created = await createCustomerNow();
        if (!created) {
          setSubmitting(false);
          return; // custError already explains the failure, in context
        }
        customerId = created;
      }

      // --- step 2: case (idempotent across retries) -----------------------
      let caseId = createdCaseId;
      if (!caseId) {
        const res = await apiSend<{ data: { id: string } }>("/api/cases", "POST", {
          customerId,
          title: caseTitle,
          priority,
          classification,
          siteIds: source === "existing" ? selectedSiteIds : [],
          questionnaire: {
            telephonyEndpointsCount: telephonyEndpoints,
            telephonyCategory,
            telephonyBreakdown: {
              executiveCount: bdExecutive,
              standardCount: bdStandard,
              receptionistCount: bdReception,
              softphoneOnlyCount: bdSoftphone
            },
            hasLegacyIsdnT0T2: hasLegacyIsdn,
            hasExistingSipTrunk,
            desiredTelephonyFeatures: [...telephonyFeatures],
            telephonyAction,
            internetStatus,
            existingBandwidthDownMbps: existingDown,
            existingBandwidthUpMbps: existingUp,
            desiredBandwidthDownMbps: desiredDown,
            desiredBandwidthUpMbps: desiredUp,
            isSymmetricalRequired: isSymmetrical,
            gtrRequiredHours: gtrHours,
            requiresCellularBackup: cellularBackup,
            requiresMultiSiteSdWan: sdWan,
            wifiCoverageRequired: wifiCoverage,
            wifiDesiredFeatures: [...wifiFeatures],
            wifiOutdoorRequired: wifiOutdoor,
            hasExistingFirewall: hasFirewall,
            existingFirewallModel: firewallModel.trim() || undefined,
            firewallAgeYears: firewallAge,
            firewallLicenseValid,
            requiredSecurityCapabilities: [...securityCaps],
            concurrentVpnUsersNeeded: vpnUsers,
            requiresCaptivePortal: guestPortal,
            securityComplianceRequirement: compliance.trim() || undefined
          }
        });
        caseId = res.data.id;
        setCreatedCaseId(caseId);
      }

      // --- step 3: expert escalation (never blocks the case) --------------
      const failures: string[] = [];
      if (expertNeeded && !expertDone) {
        try {
          await apiSend(`/api/cases/${caseId}/expert-request`, "POST", {
            domain: expertDomain,
            questionTitle: expertTitle.trim(),
            questionDetail: expertDetail.trim(),
            priority: expertPriority
          });
          setExpertDone(true);
        } catch {
          failures.push(t.caseNew.expertCreateError);
        }
      }

      // --- step 4: offer draft (never blocks the case) --------------------
      if (offerWanted && !offerDone) {
        try {
          await apiSend(`/api/cases/${caseId}/offer`, "POST", {
            title: offerTitle.trim() || undefined,
            summaryExecutive: offerSummary.trim() || undefined,
            technicalAssumptions: offerAssumptions
              .split("\n")
              .map((a) => a.trim())
              .filter(Boolean),
            contractTermMonths: offerTerm
          });
          setOfferDone(true);
        } catch {
          failures.push(t.caseNew.offerCreateError);
        }
      }

      if (failures.length > 0) {
        // The case EXISTS — never recreate it. Show the workspace link and
        // keep the submit button as a retry for the failed calls only.
        setPostFailures(failures);
        setSubmitting(false);
        return;
      }

      router.push(`/cases/${caseId}`);
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : t.caseNew.createError);
      setSubmitting(false);
    }
  };

  const field =
    "w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500";
  const label = "block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1";
  const cardCls = (active: boolean) =>
    `flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition ${
      active
        ? "bg-blue-50 dark:bg-blue-950/40 border-blue-400"
        : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:border-slate-300"
    }`;

  if (loading) {
    return (
      <div
        role="status"
        className="max-w-3xl mx-auto py-16 flex items-center justify-center gap-2 text-sm text-slate-600 dark:text-slate-400"
      >
        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> {t.common.loading}
      </div>
    );
  }

  if (!canCreate) {
    return (
      <div className="max-w-3xl mx-auto py-16 text-center text-sm text-slate-500">
        {t.caseNew.noPermission}
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <Link
        href="/cases"
        className="text-xs font-semibold text-slate-500 hover:text-slate-800 flex items-center gap-1.5"
      >
        <ArrowLeft className="w-4 h-4" /> {t.navigation.cases}
      </Link>

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 shadow-xs space-y-8"
      >
        <div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <PlusCircle className="w-5 h-5 text-blue-600" aria-hidden="true" />
            {t.caseNew.title}
          </h1>
          <p className="text-xs text-slate-500 mt-1">{t.caseNew.subtitle}</p>
        </div>

        {loadError && (
          <div className="rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 p-3 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{loadError}</span>
          </div>
        )}

        {/* ============================ STEP 1 ============================ */}
        <section className="space-y-4" aria-labelledby="wizard-step-1">
          <StepHeader id="wizard-step-1" n="1" title={t.caseNew.step1} />

          <fieldset disabled={!!createdCaseId} className="min-w-0 border-0 p-0 m-0 space-y-4">
            {source === "ready" ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 p-3">
                <span className="flex items-center gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  <Check className="w-4 h-4" aria-hidden="true" />
                  {t.caseNew.customerReady}:
                  <span className="font-normal">
                    {createdCustomerName ||
                      customers.find((c) => c.id === createdCustomerId)?.companyName}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={changeCustomer}
                  className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 underline hover:no-underline"
                >
                  {t.caseNew.changeCustomer}
                </button>
              </div>
            ) : (
              <>
                {/* Choice cards — creating a new customer comes FIRST. */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className={cardCls(source === "new")}>
                    <input
                      type="radio"
                      name="customer-source"
                      checked={source === "new"}
                      onChange={() => {
                        setSource("new");
                        setCustError(null);
                      }}
                      className="mt-0.5"
                    />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                        <Building2 className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                        {t.caseNew.newCustomerChoice}
                      </span>
                      <span className="block text-[11px] text-slate-500 mt-0.5">
                        {t.caseNew.newCustomerChoiceHint}
                      </span>
                    </span>
                  </label>

                  {customers.length > 0 && (
                    <label className={cardCls(source === "existing")}>
                      <input
                        type="radio"
                        name="customer-source"
                        checked={source === "existing"}
                        onChange={() => {
                          setSource("existing");
                          setCustError(null);
                          if (!selectedCustomerId && customers.length > 0) {
                            setSelectedCustomerId(customers[0].id);
                          }
                        }}
                        className="mt-0.5"
                      />
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                          <Users className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                          {t.caseNew.existingCustomerChoice}
                        </span>
                        <span className="block text-[11px] text-slate-500 mt-0.5">
                          {t.caseNew.existingCustomerChoiceHint}
                        </span>
                      </span>
                    </label>
                  )}
                </div>

                {source === "new" ? (
                  /* Inline creation — the whole point: never leave this page. */
                  <div className="space-y-4 rounded-xl border border-slate-200 dark:border-slate-700 p-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="cust-company" className={label}>
                          {t.customers.companyName} *
                        </label>
                        <input
                          id="cust-company"
                          type="text"
                          required
                          minLength={2}
                          maxLength={200}
                          placeholder="AeroTech Solutions"
                          value={custCompany}
                          onChange={(e) => setCustCompany(e.target.value)}
                          className={field}
                        />
                      </div>
                      <div>
                        <label htmlFor="cust-vat" className={label}>
                          {t.customers.sirenVat} *
                        </label>
                        <input
                          id="cust-vat"
                          type="text"
                          required
                          maxLength={40}
                          placeholder="FR12345678901"
                          value={custVat}
                          onChange={(e) => setCustVat(e.target.value)}
                          className={field}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label htmlFor="cust-segment" className={label}>
                          {t.customers.segment}
                        </label>
                        <select
                          id="cust-segment"
                          value={custSegment}
                          onChange={(e) =>
                            setCustSegment(e.target.value as (typeof SEGMENTS)[number])
                          }
                          className={field}
                        >
                          {SEGMENTS.map((s) => (
                            <option key={s} value={s}>
                              {tr(t.segments, s)}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      {t.customers.primaryContactTitle}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="cust-contact-name" className={label}>
                          {t.customers.contactFullName} *
                        </label>
                        <input
                          id="cust-contact-name"
                          type="text"
                          required
                          maxLength={120}
                          value={custContactName}
                          onChange={(e) => setCustContactName(e.target.value)}
                          className={field}
                        />
                      </div>
                      <div>
                        <label htmlFor="cust-contact-email" className={label}>
                          {t.customers.contactEmail} *
                        </label>
                        <input
                          id="cust-contact-email"
                          type="email"
                          required
                          maxLength={200}
                          value={custContactEmail}
                          onChange={(e) => setCustContactEmail(e.target.value)}
                          className={field}
                        />
                      </div>
                      <div>
                        <label htmlFor="cust-contact-phone" className={label}>
                          {t.customers.contactPhone} *
                        </label>
                        <input
                          id="cust-contact-phone"
                          type="tel"
                          required
                          minLength={5}
                          maxLength={40}
                          value={custContactPhone}
                          onChange={(e) => setCustContactPhone(e.target.value)}
                          className={field}
                        />
                      </div>
                      <div>
                        <label htmlFor="cust-contact-position" className={label}>
                          {t.customers.contactPosition} *
                        </label>
                        <input
                          id="cust-contact-position"
                          type="text"
                          required
                          maxLength={120}
                          value={custContactPosition}
                          onChange={(e) => setCustContactPosition(e.target.value)}
                          className={field}
                        />
                      </div>
                    </div>

                    {custError && (
                      <div className="rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 p-3 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 flex-shrink-0" />
                        <span>{custError}</span>
                      </div>
                    )}

                    <div className="flex justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleCreateAndContinue}
                        disabled={custCreating}
                      >
                        {custCreating ? (
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Check className="w-4 h-4" aria-hidden="true" />
                        )}{" "}
                        {t.caseNew.useThisCustomer}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <label htmlFor="new-case-customer" className={label}>
                      {t.caseNew.selectCustomer}
                    </label>
                    <select
                      id="new-case-customer"
                      value={selectedCustomerId}
                      onChange={(e) => setSelectedCustomerId(e.target.value)}
                      className={field}
                    >
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.companyName} ({c.sirenOrVat}) • {tr(t.segments, c.industrySegment)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </>
            )}
          </fieldset>
        </section>

        {/* ============================ STEP 2 ============================ */}
        <section className="space-y-4 pt-6 border-t border-slate-100 dark:border-slate-800" aria-labelledby="wizard-step-2">
          <StepHeader id="wizard-step-2" n="2" title={t.caseNew.step2} />

          <div>
            <label htmlFor="new-case-title" className={label}>
              {t.caseNew.caseTitle}
            </label>
            <input
              id="new-case-title"
              type="text"
              required
              minLength={3}
              maxLength={200}
              placeholder={t.caseNew.titlePlaceholder}
              value={caseTitle}
              onChange={(e) => setCaseTitle(e.target.value)}
              className={field}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="new-case-priority" className={label}>
                {t.caseNew.priorityLabel}
              </label>
              <select
                id="new-case-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as (typeof PRIORITIES)[number])}
                className={field}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p === "URGENT" ? t.caseNew.urgentSla : tr(t.priorities, p)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="new-case-classification" className={label}>
                {t.caseNew.classificationLabel}
              </label>
              <select
                id="new-case-classification"
                value={classification}
                onChange={(e) =>
                  setClassification(e.target.value as (typeof CLASSIFICATIONS)[number])
                }
                className={field}
              >
                {CLASSIFICATIONS.map((c) => (
                  <option key={c} value={c}>
                    {tr(t.classifications, c)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Sites — only meaningful once a customer account exists. */}
          {source !== "new" && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="new-case-sites" className={label}>
                  {t.caseNew.sitesInScope}
                </label>
                <Link
                  href={
                    selectedCustomerId || createdCustomerId
                      ? `/customers/${selectedCustomerId || createdCustomerId}`
                      : "/customers"
                  }
                  className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" aria-hidden="true" /> {t.caseNew.manageSites}
                </Link>
              </div>
              {sites.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-4 text-xs text-slate-500 flex items-center gap-2">
                  <Info className="w-4 h-4" aria-hidden="true" />
                  {t.caseNew.noSites}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {sites.map((s) => (
                    <label
                      key={s.id}
                      className={`flex items-center gap-3 p-2.5 rounded-xl border cursor-pointer transition ${
                        selectedSiteIds.includes(s.id)
                          ? "bg-blue-50 dark:bg-blue-950/40 border-blue-400"
                          : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:border-slate-300"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selectedSiteIds.includes(s.id)}
                        onChange={() => toggleSite(s.id)}
                        className="rounded border-slate-300"
                      />
                      <MapPin className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" aria-hidden="true" />
                      <span className="text-xs text-slate-700 dark:text-slate-300">
                        <span className="font-semibold">{s.siteName}</span> — {s.city},{" "}
                        {s.country} • {s.areaSquareMeters} m² • {s.totalStaffCount}{" "}
                        {t.caseNew.staffUnit}
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* --- grouped qualification questionnaire ---------------------- */}
          <div className="space-y-4 pt-2">
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
              {t.caseNew.intakeLabel}
            </p>

            {/* Telephony */}
            <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-700 p-4">
              <GroupHead title={t.caseNew.groupTelephony} />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="new-case-endpoints" className={label}>
                    {t.caseNew.telephonyEndpoints}
                  </label>
                  <input
                    id="new-case-endpoints"
                    type="number"
                    min={0}
                    max={100000}
                    value={telephonyEndpoints}
                    onChange={(e) => setTelephonyEndpoints(Number(e.target.value))}
                    className={field}
                  />
                </div>
                <div>
                  <label htmlFor="new-case-category" className={label}>
                    {t.caseNew.telephonyCategoryLabel}
                  </label>
                  <select
                    id="new-case-category"
                    value={telephonyCategory}
                    onChange={(e) =>
                      setTelephonyCategory(e.target.value as (typeof TELEPHONY_CATEGORIES)[number])
                    }
                    className={field}
                  >
                    {TELEPHONY_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {tr(
                          {
                            BASIC: t.caseNew.catBasic,
                            STANDARD: t.caseNew.catStandard,
                            PREMIUM: t.caseNew.catPremium,
                            MIXED: t.caseNew.catMixed
                          },
                          c
                        )}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <p className={label}>{t.caseNew.breakdownLabel}</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <NumberField
                    id="new-case-bd-executive"
                    label={t.caseNew.bdExecutive}
                    value={bdExecutive}
                    onChange={setBdExecutive}
                    field={field}
                    labelClass={label}
                  />
                  <NumberField
                    id="new-case-bd-standard"
                    label={t.caseNew.bdStandard}
                    value={bdStandard}
                    onChange={setBdStandard}
                    field={field}
                    labelClass={label}
                  />
                  <NumberField
                    id="new-case-bd-reception"
                    label={t.caseNew.bdReception}
                    value={bdReception}
                    onChange={setBdReception}
                    field={field}
                    labelClass={label}
                  />
                  <NumberField
                    id="new-case-bd-softphone"
                    label={t.caseNew.bdSoftphone}
                    value={bdSoftphone}
                    onChange={setBdSoftphone}
                    field={field}
                    labelClass={label}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <Toggle
                  checked={hasExistingSipTrunk}
                  onChange={setHasExistingSipTrunk}
                  label={t.caseNew.sipTrunkLabel}
                />
                <Toggle
                  checked={hasLegacyIsdn}
                  onChange={setHasLegacyIsdn}
                  label={t.caseNew.togIsdn}
                />
              </div>

              <div>
                <p className={label}>{t.caseNew.desiredFeaturesLabel}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {TELEPHONY_FEATURES.map((f) => (
                    <Toggle
                      key={f}
                      checked={telephonyFeatures.includes(f)}
                      onChange={(v) => toggleValue(f, telephonyFeatures, setTelephonyFeatures)}
                      label={tr(
                        {
                          CALL_RECORDING: t.caseNew.featCallRecording,
                          IVR_AUTO_ATTENDANT: t.caseNew.featIvr,
                          TEAMS_INTEGRATION: t.caseNew.featTeams,
                          MOBILE_APP: t.caseNew.featMobileApp
                        },
                        f
                      )}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="new-case-action" className={label}>
                  {t.caseNew.actionLabel}
                </label>
                <select
                  id="new-case-action"
                  value={telephonyAction}
                  onChange={(e) =>
                    setTelephonyAction(e.target.value as (typeof TELEPHONY_ACTIONS)[number])
                  }
                  className={field}
                >
                  {TELEPHONY_ACTIONS.map((a) => (
                    <option key={a} value={a}>
                      {tr(
                        {
                          RENEW: t.caseNew.actRenew,
                          MIGRATE_CLOUD: t.caseNew.actMigrate,
                          EXPAND: t.caseNew.actExpand,
                          REPLACE_ALL: t.caseNew.actReplace
                        },
                        a
                      )}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Internet & WAN */}
            <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-700 p-4">
              <GroupHead title={t.caseNew.groupConnectivity} />
              <div>
                <label htmlFor="new-case-internet-status" className={label}>
                  {t.caseNew.internetStatusLabel}
                </label>
                <select
                  id="new-case-internet-status"
                  value={internetStatus}
                  onChange={(e) =>
                    setInternetStatus(e.target.value as (typeof INTERNET_STATUSES)[number])
                  }
                  className={field}
                >
                  {INTERNET_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {tr(
                        {
                          NO_LINK: t.caseNew.netNoLink,
                          COPPER_ADSL_VDSL: t.caseNew.netCopper,
                          SHARED_FTTH: t.caseNew.netSharedFtth,
                          DEDICATED_FTTO: t.caseNew.netDedicatedFtto,
                          MULTI_LINK: t.caseNew.netMultiLink
                        },
                        s
                      )}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <NumberField
                  id="new-case-exist-down"
                  label={t.caseNew.existingDown}
                  value={existingDown}
                  onChange={setExistingDown}
                  field={field}
                  labelClass={label}
                />
                <NumberField
                  id="new-case-exist-up"
                  label={t.caseNew.existingUp}
                  value={existingUp}
                  onChange={setExistingUp}
                  field={field}
                  labelClass={label}
                />
                <NumberField
                  id="new-case-down"
                  label={t.caseNew.desiredDown}
                  value={desiredDown}
                  onChange={setDesiredDown}
                  field={field}
                  labelClass={label}
                />
                <NumberField
                  id="new-case-up"
                  label={t.caseNew.desiredUp}
                  value={desiredUp}
                  onChange={setDesiredUp}
                  field={field}
                  labelClass={label}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <Toggle
                  checked={isSymmetrical}
                  onChange={setIsSymmetrical}
                  label={t.caseNew.symmetricalLabel}
                />
                <Toggle checked={sdWan} onChange={setSdWan} label={t.caseNew.sdWanLabel} />
              </div>
            </div>

            {/* SLA & resilience */}
            <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-700 p-4">
              <GroupHead title={t.caseNew.groupSla} />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="new-case-gtr" className={label}>
                    {t.caseNew.gtrLabel}
                  </label>
                  <select
                    id="new-case-gtr"
                    value={gtrHours}
                    onChange={(e) => setGtrHours(Number(e.target.value) as 4 | 8 | 24 | 48)}
                    className={field}
                  >
                    <option value={4}>{t.caseNew.hours4}</option>
                    <option value={8}>{t.caseNew.hours8}</option>
                    <option value={24}>{t.caseNew.hours24}</option>
                    <option value={48}>{t.caseNew.hours48}</option>
                  </select>
                </div>
                <div className="flex items-end pb-1">
                  <Toggle
                    checked={cellularBackup}
                    onChange={setCellularBackup}
                    label={t.caseNew.togBackup}
                  />
                </div>
              </div>
            </div>

            {/* Wi-Fi */}
            <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-700 p-4">
              <GroupHead title={t.caseNew.groupWifi} />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <Toggle checked={wifiCoverage} onChange={setWifiCoverage} label={t.caseNew.togWifi} />
                <Toggle
                  checked={wifiOutdoor}
                  onChange={setWifiOutdoor}
                  label={t.caseNew.wifiOutdoorLabel}
                />
              </div>
              <div>
                <p className={label}>{t.caseNew.wifiFeaturesLabel}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {WIFI_FEATURES.map((f) => (
                    <Toggle
                      key={f}
                      checked={wifiFeatures.includes(f)}
                      onChange={(v) => toggleValue(f, wifiFeatures, setWifiFeatures)}
                      label={tr(
                        {
                          WIFI_6: t.caseNew.featWifi6,
                          CAPTIVE_PORTAL: t.caseNew.featCaptivePortal,
                          CODE_SMS_AUTH: t.caseNew.featCodeSms,
                          VLAN_SEGREGATION: t.caseNew.featVlan,
                          HEATMAP_SURVEY: t.caseNew.featHeatmap
                        },
                        f
                      )}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Security & firewall */}
            <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-700 p-4">
              <GroupHead title={t.caseNew.groupSecurity} />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <Toggle
                  checked={hasFirewall}
                  onChange={setHasFirewall}
                  label={t.caseNew.firewallExistingLabel}
                />
                <Toggle
                  checked={firewallLicenseValid}
                  onChange={setFirewallLicenseValid}
                  label={t.caseNew.firewallLicenseLabel}
                />
              </div>
              {hasFirewall && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="new-case-fw-model" className={label}>
                      {t.caseNew.firewallModelLabel}
                    </label>
                    <input
                      id="new-case-fw-model"
                      type="text"
                      maxLength={120}
                      placeholder="FortiGate 60D"
                      value={firewallModel}
                      onChange={(e) => setFirewallModel(e.target.value)}
                      className={field}
                    />
                  </div>
                  <NumberField
                    id="new-case-fw-age"
                    label={t.caseNew.firewallAgeLabel}
                    value={firewallAge}
                    onChange={setFirewallAge}
                    field={field}
                    labelClass={label}
                  />
                </div>
              )}
              <div>
                <p className={label}>{t.caseNew.securityCapsLabel}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {SECURITY_CAPS.map((c) => (
                    <Toggle
                      key={c}
                      checked={securityCaps.includes(c)}
                      onChange={(v) => toggleValue(c, securityCaps, setSecurityCaps)}
                      label={tr(
                        {
                          ANTIVIRUS_IPS: t.caseNew.capAntivirus,
                          SSL_DEEP_INSPECTION: t.caseNew.togSsl,
                          APPLICATION_CONTROL: t.caseNew.capAppControl,
                          IPSEC_VPN: t.caseNew.capIpsec,
                          WEB_FILTERING: t.caseNew.capWebFilter
                        },
                        c
                      )}
                    />
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <NumberField
                  id="new-case-vpn-users"
                  label={t.caseNew.vpnUsersLabel}
                  value={vpnUsers}
                  onChange={setVpnUsers}
                  field={field}
                  labelClass={label}
                />
                <div className="flex items-end pb-1">
                  <Toggle
                    checked={guestPortal}
                    onChange={setGuestPortal}
                    label={t.caseNew.guestPortalLabel}
                  />
                </div>
              </div>
              <div>
                <label htmlFor="new-case-compliance" className={label}>
                  {t.caseNew.complianceLabel}
                </label>
                <input
                  id="new-case-compliance"
                  type="text"
                  maxLength={500}
                  value={compliance}
                  onChange={(e) => setCompliance(e.target.value)}
                  className={field}
                />
              </div>
            </div>
          </div>
        </section>

        {/* ============================ STEP 3 ============================ */}
        <section className="space-y-4 pt-6 border-t border-slate-100 dark:border-slate-800" aria-labelledby="wizard-step-3">
          <StepHeader id="wizard-step-3" n="3" title={t.caseNew.step3} />

          <div className="space-y-3">
            <Toggle
              checked={expertNeeded}
              onChange={setExpertNeeded}
              label={t.caseNew.expertFlagLabel}
            />
            <p className="text-[11px] text-slate-500">{t.caseNew.expertFlagHint}</p>

            {expertNeeded && (
              <div className="space-y-4 rounded-xl border border-slate-200 dark:border-slate-700 p-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="expert-domain" className={label}>
                      {t.common.domain}
                    </label>
                    <select
                      id="expert-domain"
                      value={expertDomain}
                      onChange={(e) =>
                        setExpertDomain(e.target.value as (typeof DOMAINS)[number])
                      }
                      className={field}
                    >
                      {DOMAINS.map((d) => (
                        <option key={d} value={d}>
                          {tr(t.domains, d)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="expert-priority" className={label}>
                      {t.common.priority}
                    </label>
                    <select
                      id="expert-priority"
                      value={expertPriority}
                      onChange={(e) =>
                        setExpertPriority(e.target.value as (typeof PRIORITIES)[number])
                      }
                      className={field}
                    >
                      {PRIORITIES.map((p) => (
                        <option key={p} value={p}>
                          {tr(t.priorities, p)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label htmlFor="expert-title" className={label}>
                    {t.caseNew.expertTitleLabel}
                  </label>
                  <input
                    id="expert-title"
                    type="text"
                    maxLength={200}
                    placeholder={t.caseNew.expertTitlePlaceholder}
                    value={expertTitle}
                    onChange={(e) => setExpertTitle(e.target.value)}
                    className={field}
                  />
                </div>
                <div>
                  <label htmlFor="expert-detail" className={label}>
                    {t.caseNew.expertDetailLabel}
                  </label>
                  <textarea
                    id="expert-detail"
                    rows={4}
                    maxLength={4000}
                    placeholder={t.caseNew.expertDetailPlaceholder}
                    value={expertDetail}
                    onChange={(e) => setExpertDetail(e.target.value)}
                    className={field}
                  />
                </div>
              </div>
            )}
          </div>
        </section>

        {/* ============================ STEP 4 ============================ */}
        <section className="space-y-4 pt-6 border-t border-slate-100 dark:border-slate-800" aria-labelledby="wizard-step-4">
          <StepHeader id="wizard-step-4" n="4" title={t.caseNew.step4} />

          <div className="space-y-3">
            <Toggle
              checked={offerWanted}
              onChange={setOfferWanted}
              label={t.caseNew.offerFlagLabel}
            />
            <p className="text-[11px] text-slate-500">{t.caseNew.offerFlagHint}</p>

            {offerWanted && (
              <div className="space-y-4 rounded-xl border border-slate-200 dark:border-slate-700 p-4">
                <div>
                  <label htmlFor="offer-title" className={label}>
                    {t.caseNew.offerTitleLabel}
                  </label>
                  <input
                    id="offer-title"
                    type="text"
                    maxLength={200}
                    value={offerTitle}
                    onChange={(e) => setOfferTitle(e.target.value)}
                    className={field}
                  />
                </div>
                <div>
                  <label htmlFor="offer-summary" className={label}>
                    {t.caseNew.offerSummaryLabel}
                  </label>
                  <textarea
                    id="offer-summary"
                    rows={3}
                    maxLength={4000}
                    value={offerSummary}
                    onChange={(e) => setOfferSummary(e.target.value)}
                    className={field}
                  />
                </div>
                <div>
                  <label htmlFor="offer-assumptions" className={label}>
                    {t.caseNew.offerAssumptionsLabel}
                  </label>
                  <textarea
                    id="offer-assumptions"
                    rows={4}
                    value={offerAssumptions}
                    onChange={(e) => setOfferAssumptions(e.target.value)}
                    className={field}
                  />
                </div>
                <div>
                  <label htmlFor="offer-term" className={label}>
                    {t.offer.contractDuration}
                  </label>
                  <select
                    id="offer-term"
                    value={offerTerm}
                    onChange={(e) => setOfferTerm(Number(e.target.value) as (typeof OFFER_TERMS)[number])}
                    className={field}
                  >
                    {OFFER_TERMS.map((m) => (
                      <option key={m} value={m}>
                        {m} {t.offer.monthsUnit}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* ========================= FEEDBACK ============================= */}
        {submitError && (
          <div className="rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 p-3 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{submitError}</span>
          </div>
        )}

        {postFailures.length > 0 && (
          <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 p-3 text-xs text-amber-800 dark:text-amber-300 space-y-2">
            {postFailures.map((f) => (
              <div key={f} className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{f}</span>
              </div>
            ))}
            <ButtonLink href={`/cases/${createdCaseId}`} variant="primary" size="sm">
              {t.caseNew.openCaseInstead}
            </ButtonLink>
          </div>
        )}

        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
          <ButtonLink href="/cases" variant="outline">
            {t.common.cancel}
          </ButtonLink>
          <Button type="submit" variant="telecom" disabled={submitting}>
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="w-4 h-4" aria-hidden="true" />
            )}{" "}
            {t.caseNew.createCase}
          </Button>
        </div>
      </form>
    </div>
  );
}

function StepHeader({ id, n, title }: { id: string; n: string; title: string }) {
  return (
    <div className="flex items-center gap-2">
      <span
        aria-hidden="true"
        className="w-6 h-6 flex-shrink-0 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center"
      >
        {n}
      </span>
      <h2 id={id} className="text-sm font-bold text-slate-900 dark:text-slate-100">
        {title}
      </h2>
    </div>
  );
}

function GroupHead({ title }: { title: string }) {
  return (
    <p className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
      <span aria-hidden="true" className="w-1 h-3.5 rounded bg-blue-600" />
      {title}
    </p>
  );
}

function NumberField({
  id,
  label: labelText,
  value,
  onChange,
  field,
  labelClass
}: {
  id: string;
  label: string;
  value: number;
  onChange: (v: number) => void;
  field: string;
  labelClass: string;
}) {
  return (
    <div>
      <label htmlFor={id} className={labelClass}>
        {labelText}
      </label>
      <input
        id={id}
        type="number"
        min={0}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className={field}
      />
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  label: labelText
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 cursor-pointer">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="text-slate-700 dark:text-slate-300">{labelText}</span>
    </label>
  );
}
