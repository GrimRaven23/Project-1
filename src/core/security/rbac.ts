/**
 * RBAC (Role-Based Access Control) Policy Engine
 * Enforces least-privilege security across resources and telecom domains.
 */

import { UserRole, TelecomDomain } from "../domain/types";

export type Permission =
  // Customers & Sites
  | "customers:view"
  | "customers:view_all" // portfolio-wide visibility (managers, presales, ops, audit)
  | "customers:create"
  | "customers:update"
  | "customers:delete"
  // Cases & LifeCycle
  | "cases:view_assigned"
  | "cases:view_all"
  | "cases:create"
  | "cases:update"
  | "cases:transition_state"
  // Dynamic Questionnaire
  | "questionnaire:view"
  | "questionnaire:edit"
  | "questionnaire:submit"
  // Qualification Engine
  | "qualification:run"
  | "qualification:view"
  | "qualification:manage_rules"
  // Expert Requests & Notes
  | "expert_requests:create"
  | "expert_requests:view_queue"
  | "expert_requests:claim"
  | "expert_requests:respond"
  | "expert_notes:view_confidential" // SECURITY_SENSITIVE
  // Catalog & Products
  | "catalog:view"
  | "catalog:manage"
  // Bill of Materials (BOM)
  | "bom:view"
  | "bom:edit"
  | "bom:expert_contribute"
  // Commercial Offers
  | "offers:view"
  | "offers:create"
  | "offers:approve" // Commercial Manager only
  // Documents
  | "documents:upload"
  | "documents:download"
  | "documents:validate_extraction"
  // Audit & Administration
  | "audit:view"
  | "admin:manage_users"
  | "admin:system_config";

export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  SUPER_ADMIN: [
    "customers:view", "customers:view_all", "customers:create", "customers:update", "customers:delete",
    "cases:view_assigned", "cases:view_all", "cases:create", "cases:update", "cases:transition_state",
    "questionnaire:view", "questionnaire:edit", "questionnaire:submit",
    "qualification:run", "qualification:view", "qualification:manage_rules",
    "expert_requests:create", "expert_requests:view_queue", "expert_requests:claim", "expert_requests:respond",
    "expert_notes:view_confidential",
    "catalog:view", "catalog:manage",
    "bom:view", "bom:edit", "bom:expert_contribute",
    "offers:view", "offers:create", "offers:approve",
    "documents:upload", "documents:download", "documents:validate_extraction",
    "audit:view", "admin:manage_users", "admin:system_config"
  ],

  PLATFORM_ADMIN: [
    "customers:view", "customers:view_all", "customers:create", "customers:update",
    "cases:view_assigned", "cases:view_all", "cases:create", "cases:update", "cases:transition_state",
    "questionnaire:view", "questionnaire:edit", "questionnaire:submit",
    "qualification:run", "qualification:view", "qualification:manage_rules",
    "expert_requests:create", "expert_requests:view_queue",
    "catalog:view", "catalog:manage",
    "bom:view", "bom:edit",
    "offers:view", "offers:create",
    "documents:upload", "documents:download", "documents:validate_extraction",
    "audit:view", "admin:manage_users", "admin:system_config"
  ],

  COMMERCIAL_AGENT: [
    "customers:view", "customers:create", "customers:update",
    "cases:view_assigned", "cases:create", "cases:update", "cases:transition_state",
    "questionnaire:view", "questionnaire:edit", "questionnaire:submit",
    "qualification:run", "qualification:view",
    "expert_requests:create",
    "catalog:view",
    "bom:view",
    "offers:view", "offers:create",
    "documents:upload", "documents:download", "documents:validate_extraction"
  ],

  COMMERCIAL_MANAGER: [
    "customers:view", "customers:view_all", "customers:create", "customers:update",
    "cases:view_assigned", "cases:view_all", "cases:create", "cases:update", "cases:transition_state",
    "questionnaire:view", "questionnaire:edit", "questionnaire:submit",
    "qualification:run", "qualification:view",
    "expert_requests:create", "expert_requests:view_queue",
    "catalog:view",
    "bom:view", "bom:edit",
    "offers:view", "offers:create", "offers:approve",
    "documents:upload", "documents:download", "documents:validate_extraction",
    "audit:view"
  ],

  PRESALES_ENGINEER: [
    "customers:view", "customers:view_all",
    "cases:view_assigned", "cases:view_all", "cases:update", "cases:transition_state",
    "questionnaire:view", "questionnaire:edit",
    "qualification:run", "qualification:view",
    "expert_requests:view_queue", "expert_requests:claim", "expert_requests:respond",
    "expert_notes:view_confidential",
    "catalog:view",
    "bom:view", "bom:edit", "bom:expert_contribute",
    "offers:view", "offers:create",
    "documents:upload", "documents:download", "documents:validate_extraction"
  ],

  NETWORK_EXPERT: [
    "customers:view",
    "cases:view_assigned",
    "questionnaire:view",
    "qualification:run", "qualification:view",
    "expert_requests:view_queue", "expert_requests:claim", "expert_requests:respond",
    "expert_notes:view_confidential",
    "catalog:view",
    "bom:view", "bom:expert_contribute",
    "documents:download"
  ],

  TELEPHONY_EXPERT: [
    "customers:view",
    "cases:view_assigned",
    "questionnaire:view",
    "qualification:run", "qualification:view",
    "expert_requests:view_queue", "expert_requests:claim", "expert_requests:respond",
    "expert_notes:view_confidential",
    "catalog:view",
    "bom:view", "bom:expert_contribute",
    "documents:download"
  ],

  SECURITY_EXPERT: [
    "customers:view",
    "cases:view_assigned",
    "questionnaire:view",
    "qualification:run", "qualification:view",
    "expert_requests:view_queue", "expert_requests:claim", "expert_requests:respond",
    "expert_notes:view_confidential",
    "catalog:view",
    "bom:view", "bom:expert_contribute",
    "documents:download"
  ],

  OPERATIONS_PROVISIONING: [
    "customers:view", "customers:view_all",
    "cases:view_assigned", "cases:view_all",
    "questionnaire:view",
    "qualification:view",
    "catalog:view",
    "bom:view",
    "offers:view",
    "documents:download"
  ],

  AUDITOR_COMPLIANCE: [
    "customers:view", "customers:view_all",
    "cases:view_all",
    "questionnaire:view",
    "qualification:view",
    "expert_notes:view_confidential",
    "catalog:view",
    "bom:view",
    "offers:view",
    "documents:download",
    "audit:view"
  ]
};

export class RbacGuard {
  static hasPermission(role: UserRole, permission: Permission): boolean {
    const permissions = ROLE_PERMISSIONS[role] || [];
    return permissions.includes(permission);
  }

  static canAccessDomainExpertise(role: UserRole, domain: TelecomDomain): boolean {
    if (role === "SUPER_ADMIN" || role === "PRESALES_ENGINEER" || role === "PLATFORM_ADMIN") return true;
    if (domain === "TELEPHONY" && role === "TELEPHONY_EXPERT") return true;
    if ((domain === "NETWORK_SDWAN" || domain === "WIFI") && role === "NETWORK_EXPERT") return true;
    if (domain === "CYBERSECURITY_FIREWALL" && role === "SECURITY_EXPERT") return true;
    return false;
  }
}

/**
 * Admin-level roles: the platform's overarching/root tier.
 *
 * SUPER_ADMIN is the founding root — the only role that may mint another
 * admin-level account (or demote/deactivate one). PLATFORM_ADMIN holds
 * `admin:manage_users` for ordinary accounts but must not be able to create a
 * peer, promote itself, or touch a root account (privilege escalation).
 */
export const ADMIN_LEVEL_ROLES: readonly UserRole[] = ["SUPER_ADMIN", "PLATFORM_ADMIN"];

/** Whether a role string sits in the admin-level tier. */
export function isAdminLevelRole(role: string): boolean {
  return (ADMIN_LEVEL_ROLES as readonly string[]).includes(role);
}

/**
 * Whether `actorRole` may assign `targetRole` (POST create, PATCH role change).
 *
 * Only SUPER_ADMIN may grant an admin-level role. Everyone else — including
 * PLATFORM_ADMIN — is limited to ordinary roles.
 */
export function canAssignRole(actorRole: UserRole, targetRole: string): boolean {
  if (!isAdminLevelRole(targetRole)) return true;
  return actorRole === "SUPER_ADMIN";
}

/**
 * Whether `actorRole` may change role/isActive on an account that already
 * holds an admin-level role. Guards against a PLATFORM_ADMIN demoting or
 * deactivating the root. (Self-changes are rejected separately.)
 */
export function canManageAdminLevelTarget(actorRole: UserRole, targetRole: string): boolean {
  if (!isAdminLevelRole(targetRole)) return true;
  return actorRole === "SUPER_ADMIN";
}
