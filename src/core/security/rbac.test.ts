import { describe, it, expect } from "vitest";
import {
  RbacGuard,
  isAdminLevelRole,
  canAssignRole,
  canManageAdminLevelTarget,
} from "./rbac";
import { DataMaskingService } from "./data-masking";
import { SolutionCase } from "../domain/types";
import { SEED_CASES } from "../storage/seed-data";

describe("RBAC Policy & Field-Level Data Masking", () => {
  it("should grant commercial agents case creation and qualification permissions", () => {
    expect(RbacGuard.hasPermission("COMMERCIAL_AGENT", "cases:create")).toBe(true);
    expect(RbacGuard.hasPermission("COMMERCIAL_AGENT", "qualification:run")).toBe(true);
  });

  it("should deny commercial agents access to confidential specialist notes", () => {
    expect(RbacGuard.hasPermission("COMMERCIAL_AGENT", "expert_notes:view_confidential")).toBe(false);
  });

  it("should grant security experts access to confidential notes and response submission", () => {
    expect(RbacGuard.hasPermission("SECURITY_EXPERT", "expert_notes:view_confidential")).toBe(true);
    expect(RbacGuard.hasPermission("SECURITY_EXPERT", "expert_requests:respond")).toBe(true);
  });

  it("should strip internal confidential notes when masked for Commercial Agent persona", () => {
    const testCase: SolutionCase = JSON.parse(JSON.stringify(SEED_CASES[0]));
    expect(testCase.expertRequests[0]?.response?.internalNotes).toContain("CONFIDENTIAL SECURITY NOTE");

    const masked = DataMaskingService.maskCase(testCase, "COMMERCIAL_AGENT");
    expect(masked.expertRequests[0]?.response?.internalNotes).toContain("[REDACTED");
  });

  it("should preserve confidential notes when viewed by Security Expert or Auditor", () => {
    const testCase: SolutionCase = JSON.parse(JSON.stringify(SEED_CASES[0]));
    const expertView = DataMaskingService.maskCase(testCase, "SECURITY_EXPERT");
    expect(expertView.expertRequests[0]?.response?.internalNotes).toContain("CONFIDENTIAL SECURITY NOTE");
  });

  describe("Root-only admin tier (SUPER_ADMIN vs PLATFORM_ADMIN)", () => {
    it("identifies SUPER_ADMIN and PLATFORM_ADMIN as admin-level roles", () => {
      expect(isAdminLevelRole("SUPER_ADMIN")).toBe(true);
      expect(isAdminLevelRole("PLATFORM_ADMIN")).toBe(true);
      expect(isAdminLevelRole("COMMERCIAL_MANAGER")).toBe(false);
      expect(isAdminLevelRole("COMMERCIAL_AGENT")).toBe(false);
    });

    it("allows only SUPER_ADMIN to assign admin-level roles", () => {
      expect(canAssignRole("SUPER_ADMIN", "SUPER_ADMIN")).toBe(true);
      expect(canAssignRole("SUPER_ADMIN", "PLATFORM_ADMIN")).toBe(true);
      expect(canAssignRole("SUPER_ADMIN", "COMMERCIAL_AGENT")).toBe(true);

      expect(canAssignRole("PLATFORM_ADMIN", "SUPER_ADMIN")).toBe(false);
      expect(canAssignRole("PLATFORM_ADMIN", "PLATFORM_ADMIN")).toBe(false);
      expect(canAssignRole("PLATFORM_ADMIN", "COMMERCIAL_AGENT")).toBe(true);
      expect(canAssignRole("PLATFORM_ADMIN", "AUDITOR_COMPLIANCE")).toBe(true);
    });

    it("prevents PLATFORM_ADMIN from modifying existing admin-level accounts", () => {
      expect(canManageAdminLevelTarget("SUPER_ADMIN", "SUPER_ADMIN")).toBe(true);
      expect(canManageAdminLevelTarget("SUPER_ADMIN", "PLATFORM_ADMIN")).toBe(true);
      expect(canManageAdminLevelTarget("PLATFORM_ADMIN", "SUPER_ADMIN")).toBe(false);
      expect(canManageAdminLevelTarget("PLATFORM_ADMIN", "PLATFORM_ADMIN")).toBe(false);
      expect(canManageAdminLevelTarget("PLATFORM_ADMIN", "COMMERCIAL_AGENT")).toBe(true);
    });
  });
});
