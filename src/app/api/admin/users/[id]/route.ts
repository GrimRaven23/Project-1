import { NextRequest, NextResponse } from "next/server";
import { DatabaseRepository } from "@/core/storage/database";
import { ApiGuard } from "@/core/security/api-guard";
import { AuditService } from "@/core/audit/audit-logger";
import { ROLE_PERMISSIONS, canAssignRole, canManageAdminLevelTarget } from "@/core/security/rbac";
import { UserRole } from "@/core/domain/types";
import { z } from "zod";
import bcrypt from "bcryptjs";

/**
 * PATCH /api/admin/users/[id] — update an account (role, state, profile,
 * password).
 *
 * SECURITY: requires `admin:manage_users` server-side. Four invariants are
 * enforced here because they cannot be trusted to the client:
 *
 *   1. Self-lockout guard — an administrator can neither deactivate their own
 *      account nor change their own role (nobody can demote themselves into a
 *      locked-out state mid-session).
 *   2. Last-manager guard — the update is rejected (409) if it would leave
 *      ZERO active holders of `admin:manage_users`, which would make the
 *      workspace permanently unadministrable.
 *   3. Secret hygiene — the password is hashed (bcrypt cost 10) and the
 *      response never contains any hash.
 *   4. Root-only admin tier — only SUPER_ADMIN may grant an admin-level role
 *      or modify an account that already holds one (a PLATFORM_ADMIN cannot
 *      demote, deactivate or reset the root).
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const guard = await ApiGuard.verifyAccess(request, "admin:manage_users");
  if (guard instanceof NextResponse) return guard;
  const actor = guard.user;

  const target = await DatabaseRepository.getUserById(id);
  if (!target) return ApiGuard.notFound("User");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return ApiGuard.badRequest("Request body must be valid JSON");
  }

  const parsed = UpdateUserSchema.safeParse(body);
  if (!parsed.success) {
    return ApiGuard.badRequest(
      parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")
    );
  }
  const patch = parsed.data;

  if (patch.role !== undefined && !Object.hasOwn(ROLE_PERMISSIONS, patch.role)) {
    return ApiGuard.badRequest(`Unknown role '${patch.role}'`);
  }

  // Invariant 1: self-lockout guard.
  if (target.id === actor.id) {
    if (patch.isActive === false) {
      return ApiGuard.badRequest("You cannot deactivate your own account");
    }
    if (patch.role !== undefined && patch.role !== actor.role) {
      return ApiGuard.badRequest("You cannot change your own role");
    }
  }

  // Invariant 4: root-only admin tier.
  //   a) granting an admin-level role is SUPER_ADMIN's exclusive right;
  //   b) modifying an account that already holds an admin-level role
  //      (role, active state or password) is too — except on your own row,
  //      which invariant 1 already constrains.
  if (patch.role !== undefined && !canAssignRole(actor.role, patch.role)) {
    return NextResponse.json(
      {
        error:
          "Only the Super Administrator can grant admin-level roles (SUPER_ADMIN / PLATFORM_ADMIN)",
      },
      { status: 403 }
    );
  }
  if (
    target.id !== actor.id &&
    (patch.role !== undefined || patch.isActive !== undefined || patch.password !== undefined) &&
    !canManageAdminLevelTarget(actor.role, target.role)
  ) {
    return NextResponse.json(
      { error: "Only the Super Administrator can modify an admin-level account" },
      { status: 403 }
    );
  }

  // Invariant 2: last-manager guard — simulate the update first.
  const nextRole = (patch.role ?? target.role) as UserRole;
  const nextActive = patch.isActive ?? target.isActive ?? true;
  if (!nextActive || !hasManageUsers(nextRole)) {
    const all = await DatabaseRepository.getUsers();
    const survivors = all.filter((u) =>
      u.id === target.id
        ? nextActive && hasManageUsers(nextRole)
        : u.isActive !== false && hasManageUsers(u.role)
    );
    if (survivors.length === 0) {
      return NextResponse.json(
        {
          error:
            "Refused: this change would leave no active account with admin:manage_users. Promote another administrator first.",
        },
        { status: 409 }
      );
    }
  }

  const updated = await DatabaseRepository.saveUser({
    ...target,
    name: patch.name?.trim() ?? target.name,
    department: patch.department?.trim() ?? target.department,
    role: nextRole,
    isActive: nextActive,
    ...(patch.password !== undefined
      ? { passwordHash: bcrypt.hashSync(patch.password, 10) }
      : {}),
  });

  await AuditService.logEvent({
    actorId: actor.id,
    actorName: actor.name,
    actorRole: actor.role,
    action: "ADMIN_USER_UPDATED",
    resource: "User",
    resourceId: updated.id,
    newState: {
      email: updated.email,
      role: updated.role,
      isActive: updated.isActive,
      passwordChanged: patch.password !== undefined,
    },
    ipAddress: request.headers.get("x-forwarded-for") || undefined,
  });

  const { passwordHash: _hash, ...safeUser } = updated;
  return NextResponse.json({
    data: { ...safeUser, isActive: updated.isActive !== false },
  });
}

/** Whether a role grants user-management (used by the last-manager guard). */
function hasManageUsers(role: string): boolean {
  return (ROLE_PERMISSIONS[role as UserRole] ?? []).includes("admin:manage_users");
}

const UpdateUserSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    role: z.string().trim().min(1).optional(),
    department: z.string().trim().min(1).max(120).optional(),
    isActive: z.boolean().optional(),
    password: z.string().min(12, "password must be at least 12 characters").max(200).optional(),
  })
  .refine(
    (v) =>
      v.name !== undefined ||
      v.role !== undefined ||
      v.department !== undefined ||
      v.isActive !== undefined ||
      v.password !== undefined,
    { message: "at least one field to update is required" }
  );
