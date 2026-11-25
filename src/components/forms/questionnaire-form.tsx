"use client";

import React, { useState } from "react";
import { DynamicQuestionnaireAnswer } from "@/core/domain/types";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n/context";
import { Phone, Globe, Wifi, Shield, Save, CheckCircle2 } from "lucide-react";

interface QuestionnaireFormProps {
  initialData: DynamicQuestionnaireAnswer;
  onSave: (data: DynamicQuestionnaireAnswer) => void;
}

export const QuestionnaireForm: React.FC<QuestionnaireFormProps> = ({ initialData, onSave }) => {
  const { t } = useI18n();
  const [formData, setFormData] = useState<DynamicQuestionnaireAnswer>(initialData);
  const [savedSuccess, setSavedSuccess] = useState(false);

  const handleChange = <K extends keyof DynamicQuestionnaireAnswer>(
    field: K,
    value: DynamicQuestionnaireAnswer[K]
  ) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleBreakdownChange = (field: keyof DynamicQuestionnaireAnswer["telephonyBreakdown"], value: number) => {
    setFormData((prev) => ({
      ...prev,
      telephonyBreakdown: {
        ...prev.telephonyBreakdown,
        [field]: value
      }
    }));
  };

  const toggleFeature = (listField: "desiredTelephonyFeatures" | "wifiDesiredFeatures" | "requiredSecurityCapabilities", item: string) => {
    const list = formData[listField] || [];
    const updated = list.includes(item) ? list.filter((i) => i !== item) : [...list, item];
    handleChange(listField, updated);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(formData);
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3000);
  };

  const labelCls = "block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1";
  const selectCls = "w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs";

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* 1. Telephony Section */}
      <div className="rounded-xl border border-purple-200 dark:border-purple-900 bg-purple-50/30 dark:bg-purple-950/20 p-5 space-y-4">
        <div className="flex items-center gap-2 text-purple-700 dark:text-purple-400 font-bold text-sm">
          <Phone className="w-4 h-4" aria-hidden="true" />
          <span>{t.questionnaire.sectionTelephony}</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className={labelCls}>
              {t.questionnaire.totalEndpoints}
            </label>
            <input
              type="number"
              min="0"
              value={formData.telephonyEndpointsCount}
              onChange={(e) => handleChange("telephonyEndpointsCount", parseInt(e.target.value) || 0)}
              className={selectCls}
            />
          </div>

          <div>
            <label className={labelCls}>
              {t.questionnaire.endpointTier}
            </label>
            <select
              value={formData.telephonyCategory}
              onChange={(e) => handleChange("telephonyCategory", e.target.value as any)}
              className={selectCls}
            >
              <option value="BASIC">{t.questionnaire.optBasic}</option>
              <option value="PREMIUM">{t.questionnaire.optPremium}</option>
              <option value="MIXED">{t.questionnaire.optMixed}</option>
            </select>
          </div>

          <div>
            <label className={labelCls}>
              {t.questionnaire.desiredAction}
            </label>
            <select
              value={formData.telephonyAction}
              onChange={(e) => handleChange("telephonyAction", e.target.value as any)}
              className={selectCls}
            >
              <option value="MIGRATE_CLOUD">{t.questionnaire.optMigrateCloud}</option>
              <option value="REPLACE_ALL">{t.questionnaire.optReplaceAll}</option>
              <option value="RENEW">{t.questionnaire.optRenew}</option>
              <option value="EXPAND">{t.questionnaire.optExpand}</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 bg-white dark:bg-slate-900 p-3 rounded-lg border border-purple-100 dark:border-purple-900/50">
          <div>
            <label className="block text-[11px] text-slate-500">{t.questionnaire.executiveDesks}</label>
            <input
              type="number"
              min="0"
              value={formData.telephonyBreakdown.executiveCount}
              onChange={(e) => handleBreakdownChange("executiveCount", parseInt(e.target.value) || 0)}
              className="w-full border rounded px-2 py-1 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500">{t.questionnaire.standardUsers}</label>
            <input
              type="number"
              min="0"
              value={formData.telephonyBreakdown.standardCount}
              onChange={(e) => handleBreakdownChange("standardCount", parseInt(e.target.value) || 0)}
              className="w-full border rounded px-2 py-1 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500">{t.questionnaire.receptionistConsole}</label>
            <input
              type="number"
              min="0"
              value={formData.telephonyBreakdown.receptionistCount}
              onChange={(e) => handleBreakdownChange("receptionistCount", parseInt(e.target.value) || 0)}
              className="w-full border rounded px-2 py-1 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500">{t.questionnaire.softphoneOnly}</label>
            <input
              type="number"
              min="0"
              value={formData.telephonyBreakdown.softphoneOnlyCount}
              onChange={(e) => handleBreakdownChange("softphoneOnlyCount", parseInt(e.target.value) || 0)}
              className="w-full border rounded px-2 py-1 text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-4 pt-1">
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={formData.hasLegacyIsdnT0T2}
              onChange={(e) => handleChange("hasLegacyIsdnT0T2", e.target.checked)}
              className="rounded text-purple-600 focus:ring-purple-500"
            />
            <span>{t.questionnaire.legacyIsdn}</span>
          </label>
        </div>
      </div>

      {/* 2. Internet & WAN Section */}
      <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/30 dark:bg-blue-950/20 p-5 space-y-4">
        <div className="flex items-center gap-2 text-blue-700 dark:text-blue-400 font-bold text-sm">
          <Globe className="w-4 h-4" aria-hidden="true" />
          <span>{t.questionnaire.sectionInternet}</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className={labelCls}>
              {t.questionnaire.currentLinkType}
            </label>
            <select
              value={formData.internetStatus}
              onChange={(e) => handleChange("internetStatus", e.target.value as any)}
              className={selectCls}
            >
              <option value="COPPER_ADSL_VDSL">{t.questionnaire.optCopper}</option>
              <option value="SHARED_FTTH">{t.questionnaire.optSharedFtth}</option>
              <option value="DEDICATED_FTTO">{t.questionnaire.optDedicatedFtto}</option>
              <option value="NO_LINK">{t.questionnaire.optNoLink}</option>
            </select>
          </div>

          <div>
            <label className={labelCls}>
              {t.questionnaire.targetDownload}
            </label>
            <input
              type="number"
              min="10"
              step="50"
              value={formData.desiredBandwidthDownMbps}
              onChange={(e) => handleChange("desiredBandwidthDownMbps", parseInt(e.target.value) || 100)}
              className={selectCls}
            />
          </div>

          <div>
            <label className={labelCls}>
              {t.questionnaire.targetUpload}
            </label>
            <input
              type="number"
              min="10"
              step="50"
              value={formData.desiredBandwidthUpMbps}
              onChange={(e) => handleChange("desiredBandwidthUpMbps", parseInt(e.target.value) || 100)}
              className={selectCls}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className={labelCls}>
              {t.questionnaire.gtrLabel}
            </label>
            <select
              value={formData.gtrRequiredHours}
              onChange={(e) => handleChange("gtrRequiredHours", parseInt(e.target.value) as any)}
              className={selectCls}
            >
              <option value={4}>{t.questionnaire.gtr4}</option>
              <option value={8}>{t.questionnaire.gtr8}</option>
              <option value={24}>{t.questionnaire.gtr24}</option>
            </select>
          </div>

          <div className="flex flex-col justify-center space-y-2 pt-2">
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={formData.isSymmetricalRequired}
                onChange={(e) => handleChange("isSymmetricalRequired", e.target.checked)}
                className="rounded text-blue-600 focus:ring-blue-500"
              />
              <span>{t.questionnaire.symmetrical}</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={formData.requiresCellularBackup}
                onChange={(e) => handleChange("requiresCellularBackup", e.target.checked)}
                className="rounded text-blue-600 focus:ring-blue-500"
              />
              <span>{t.questionnaire.cellularBackup}</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={formData.requiresMultiSiteSdWan}
                onChange={(e) => handleChange("requiresMultiSiteSdWan", e.target.checked)}
                className="rounded text-blue-600 focus:ring-blue-500"
              />
              <span>{t.questionnaire.sdwanMesh}</span>
            </label>
          </div>
        </div>
      </div>

      {/* 3. Wi-Fi Coverage Section */}
      <div className="rounded-xl border border-cyan-200 dark:border-cyan-900 bg-cyan-50/30 dark:bg-cyan-950/20 p-5 space-y-4">
        <div className="flex items-center gap-2 text-cyan-700 dark:text-cyan-400 font-bold text-sm">
          <Wifi className="w-4 h-4" aria-hidden="true" />
          <span>{t.questionnaire.sectionWifi}</span>
        </div>

        <div className="flex items-center gap-4">
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
            <input
              type="checkbox"
              checked={formData.wifiCoverageRequired}
              onChange={(e) => handleChange("wifiCoverageRequired", e.target.checked)}
              className="rounded text-cyan-600 focus:ring-cyan-500"
            />
            <span>{t.questionnaire.wifiRequired}</span>
          </label>
        </div>

        {formData.wifiCoverageRequired && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 pt-2">
            {[
              { id: "WIFI_6", label: t.questionnaire.wifi6 },
              { id: "CAPTIVE_PORTAL", label: t.questionnaire.captivePortal },
              { id: "CODE_SMS_AUTH", label: t.questionnaire.smsAuth },
              { id: "VLAN_SEGREGATION", label: t.questionnaire.vlanIsolation }
            ].map((feat) => {
              const checked = (formData.wifiDesiredFeatures || []).includes(feat.id);
              return (
                <button
                  type="button"
                  key={feat.id}
                  onClick={() => toggleFeature("wifiDesiredFeatures", feat.id)}
                  aria-pressed={checked}
                  className={`p-2.5 rounded-lg border text-left text-xs font-medium transition-colors ${
                    checked
                      ? "bg-cyan-100 dark:bg-cyan-950 border-cyan-300 dark:border-cyan-800 text-cyan-900 dark:text-cyan-200"
                      : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {feat.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. Security & Firewall Section */}
      <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/30 dark:bg-rose-950/20 p-5 space-y-4">
        <div className="flex items-center gap-2 text-rose-700 dark:text-rose-400 font-bold text-sm">
          <Shield className="w-4 h-4" aria-hidden="true" />
          <span>{t.questionnaire.sectionSecurity}</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2">
              <input
                type="checkbox"
                checked={formData.hasExistingFirewall}
                onChange={(e) => handleChange("hasExistingFirewall", e.target.checked)}
                className="rounded text-rose-600 focus:ring-rose-500"
              />
              <span>{t.questionnaire.hasFirewall}</span>
            </label>
            {formData.hasExistingFirewall && (
              <input
                type="text"
                placeholder={t.questionnaire.firewallModel}
                aria-label={t.questionnaire.firewallModel}
                value={formData.existingFirewallModel || ""}
                onChange={(e) => handleChange("existingFirewallModel", e.target.value)}
                className={selectCls}
              />
            )}
          </div>

          <div>
            <label className={labelCls}>
              {t.questionnaire.firewallAge}
            </label>
            <input
              type="number"
              min="0"
              value={formData.firewallAgeYears}
              onChange={(e) => handleChange("firewallAgeYears", parseInt(e.target.value) || 0)}
              className={selectCls}
            />
          </div>

          <div>
            <label className={labelCls}>
              {t.questionnaire.vpnUsers}
            </label>
            <input
              type="number"
              min="0"
              value={formData.concurrentVpnUsersNeeded}
              onChange={(e) => handleChange("concurrentVpnUsersNeeded", parseInt(e.target.value) || 0)}
              className={selectCls}
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
            {t.questionnaire.ngsFeatures}
          </label>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            {[
              { id: "ANTIVIRUS_IPS", label: t.questionnaire.antivirusIps },
              { id: "SSL_DEEP_INSPECTION", label: t.questionnaire.sslInspection },
              { id: "APPLICATION_CONTROL", label: t.questionnaire.appControl },
              { id: "IPSEC_VPN", label: t.questionnaire.ipsecVpn }
            ].map((feat) => {
              const checked = (formData.requiredSecurityCapabilities || []).includes(feat.id);
              return (
                <button
                  type="button"
                  key={feat.id}
                  onClick={() => toggleFeature("requiredSecurityCapabilities", feat.id)}
                  aria-pressed={checked}
                  className={`p-2.5 rounded-lg border text-left text-xs font-medium transition-colors ${
                    checked
                      ? "bg-rose-100 dark:bg-rose-950 border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200"
                      : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {feat.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between pt-4 border-t border-slate-200 dark:border-slate-800">
        <div>
          {savedSuccess && (
            <span role="status" className="flex items-center gap-1.5 text-xs text-emerald-600 font-semibold animate-in fade-in">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" /> {t.questionnaire.savedOk}
            </span>
          )}
        </div>
        <Button type="submit" variant="telecom" size="md">
          <Save className="w-4 h-4" aria-hidden="true" /> {t.questionnaire.saveBaseline}
        </Button>
      </div>
    </form>
  );
};
