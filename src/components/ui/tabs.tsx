"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * WAI-ARIA tabs pattern (WCAG 4.1.2 / 2.1.1):
 *   - role="tablist" on the container, role="tab" on each trigger,
 *   - aria-selected + aria-controls wiring, roving tabindex (only the active
 *     tab is focusable), and Arrow/Home/End keyboard navigation.
 * The previous implementation rendered plain <button>s with no semantics,
 * which screen readers announced as an unlabelled group of toggles.
 */
interface TabsContextType {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  registerTab: (tab: string) => void;
  tabValues: string[];
}

const TabsContext = createContext<TabsContextType | undefined>(undefined);

export const tabDomId = (value: string) => `tab-${value}`;
export const tabPanelId = (value: string) => `tabpanel-${value}`;

export const Tabs: React.FC<{
  defaultValue: string;
  value?: string;
  onValueChange?: (val: string) => void;
  children: React.ReactNode;
  className?: string;
}> = ({ defaultValue, value, onValueChange, children, className }) => {
  const [internalTab, setInternalTab] = useState(defaultValue);
  const [tabValues, setTabValues] = useState<string[]>([]);
  const activeTab = value !== undefined ? value : internalTab;

  const setActiveTab = (tab: string) => {
    if (value === undefined) setInternalTab(tab);
    onValueChange?.(tab);
  };

  // Stable identity: triggers register exactly once per value, so the effect
  // below never loops and never needs an exhaustive-deps suppression.
  const registerTab = useCallback((tab: string) => {
    setTabValues((prev) => (prev.includes(tab) ? prev : [...prev, tab]));
  }, []);

  return (
    <TabsContext.Provider value={{ activeTab, setActiveTab, registerTab, tabValues }}>
      <div className={cn("w-full", className)}>{children}</div>
    </TabsContext.Provider>
  );
};

export const TabsList: React.FC<{ children: React.ReactNode; className?: string; "aria-label"?: string }> = ({
  children,
  className,
  ...rest
}) => (
  <div
    role="tablist"
    className={cn(
      "inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl border border-slate-200/80 dark:border-slate-700/60 overflow-x-auto max-w-full",
      className
    )}
    {...rest}
  >
    {children}
  </div>
);

export const TabsTrigger: React.FC<{
  value: string;
  children: React.ReactNode;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  className?: string;
}> = ({ value, children, icon, badge, className }) => {
  const context = useContext(TabsContext);
  if (!context) throw new Error("TabsTrigger must be inside Tabs");
  const isActive = context.activeTab === value;
  const { registerTab } = context;
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    registerTab(value);
  }, [registerTab, value]);

  const focusTab = (target: string) => {
    // The trigger stays mounted across activation, so the new active tab can
    // be focused after React commits the state change.
    requestAnimationFrame(() => document.getElementById(tabDomId(target))?.focus());
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const order = context.tabValues;
    const idx = order.indexOf(value);
    if (idx === -1) return;
    let next: string | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = order[(idx + 1) % order.length];
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = order[(idx - 1 + order.length) % order.length];
    else if (e.key === "Home") next = order[0];
    else if (e.key === "End") next = order[order.length - 1];
    if (next) {
      e.preventDefault();
      context.setActiveTab(next);
      focusTab(next);
    }
  };

  return (
    <button
      ref={buttonRef}
      id={tabDomId(value)}
      role="tab"
      type="button"
      aria-selected={isActive}
      aria-controls={tabPanelId(value)}
      tabIndex={isActive ? 0 : -1}
      onClick={() => context.setActiveTab(value)}
      onKeyDown={onKeyDown}
      className={cn(
        "inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-600",
        isActive
          ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs"
          : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200",
        className
      )}
    >
      {icon}
      {children}
      {badge}
    </button>
  );
};

export const TabsContent: React.FC<{ value: string; children: React.ReactNode; className?: string }> = ({
  value,
  children,
  className
}) => {
  const context = useContext(TabsContext);
  if (!context) throw new Error("TabsContent must be inside Tabs");
  if (context.activeTab !== value) return null;

  return (
    <div
      role="tabpanel"
      id={tabPanelId(value)}
      aria-labelledby={tabDomId(value)}
      tabIndex={0}
      className={cn("mt-4 animate-in fade-in-50 duration-150 focus-visible:outline-none", className)}
    >
      {children}
    </div>
  );
};
