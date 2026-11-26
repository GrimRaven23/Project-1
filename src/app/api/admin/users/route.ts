import { NextRequest, NextResponse } from "next/server";
import { DatabaseRepository } from "@/core/storage/database";
import { ApiGuard } from "@/core/security/api-guard";
import { AuditService } from "@/core/audit/audit-logger";
import { ROLE_PERMISSIONS, canAssignRole } from "@/core/security/rbac";
import { UserRole } from "@/core/domain/types";
import { z } from "zod";
import bcrypt from "bcryptjs";

/**
 * GET /api/admin/users — live user directory for the admin workspace.
 *
 * SECURITY: requires `admin:manage_users` server-side (Super Admin /
 * Platform Admin only) and returns ONLY non-secret fields — password hashes
 * never leave the server.
 *
 * This endpoint replaces a client-side `import { SEED_USERS }` in
 * src/app/admin/page.tsx which bundled the demo password hash and every
 * seeded identity into browser JavaScript (finding F-SEC-02) and rendered a
 * static seed list instead of the real accounts in the database.
 */
export async function GET(request: NextRequest) {
  const guard = await ApiGuard.verifyAccess(request, "admin:manage_users");
  if (guard instanceof NextResponse) return guard;

  const users = (await DatabaseRepository.getUsers()).map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    department: u.department,
    isActive: u.isActive !== false,
  }));

  return NextResponse.json({ data: users, total: users.length });
}

/**
 * POST /api/admin/users — create a platform account (RBAC provisioning).
 *
 * The founding bootstrap administrator (see storage/database.ts) and any
 * account it creates all land here: only a holder of `admin:manage_users`
 * can provision accounts, and every creation is audited. The password is
 * hashed with bcrypt (cost 10, same as login) and never echoed back.
 */
export async function POST(request: NextRequest) {
  const guard = await ApiGuard.verifyAccess(request, "admin:manage_users");
  if (guard instanceof NextResponse) return guard;
  const actor = guard.user;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return ApiGuard.badRequest("Request body must be valid JSON");
  }

  const parsed = CreateUserSchema.safeParse(body);
  if (!parsed.success) {
    return ApiGuard.badRequest(
      parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")
    );
  }

  // Single source of truth for valid roles: the RBAC table's own keys.
  if (!Object.hasOwn(ROLE_PERMISSIONS, parsed.data.role)) {
    return ApiGuard.badRequest(`Unknown role '${parsed.data.role}'`);
  }
  const role = parsed.data.role as UserRole;

  // Root invariant: only SUPER_ADMIN may mint an admin-level account
  // (SUPER_ADMIN / PLATFORM_ADMIN). A PLATFORM_ADMIN holding
  // admin:manage_users must not be able to create a peer or a new root.
  if (!canAssignRole(actor.role, role)) {
    return NextResponse.json(
      {
        error:
          "Only the Super Administrator can create admin-level accounts (SUPER_ADMIN / PLATFORM_ADMIN)",
      },
      { status: 403 }
    );
  }

  const email = parsed.data.email.trim().toLowerCase();
  const existing = await DatabaseRepository.getUserByEmail(email);
  if (existing) {
    return NextResponse.json(
      { error: `An account with email '${email}' already exists` },
      { status: 409 }
    );
  }

  const user = await DatabaseRepository.saveUser({
    id: `USR-${Date.now().toString(36).toUpperCase()}`,
    name: parsed.data.name.trim(),
    email,
    role,
    department: parsed.data.department.trim(),
    passwordHash: bcrypt.hashSync(parsed.data.password, 10),
    isActive: true,
  });

  await AuditService.logEvent({
    actorId: actor.id,
    actorName: actor.name,
    actorRole: actor.role,
    action: "ADMIN_USER_CREATED",
    resource: "User",
    resourceId: user.id,
    newState: { email: user.email, role: user.role, department: user.department },
    ipAddress: request.headers.get("x-forwarded-for") || undefined,
  });

  const { passwordHash: _hash, ...safeUser } = user;
  return NextResponse.json({ data: { ...safeUser, isActive: true } }, { status: 201 });
}

const CreateUserSchema = z.object({
  name: z.string().trim().min(1, "name is required").max(120),
  email: z.string().trim().email("a valid email is required").max(200),
  role: z.string().trim().min(1, "role is required"),
  department: z.string().trim().min(1, "department is required").max(120),
  // Match the documented dev/production policy: at least 12 characters.
  password: z.string().min(12, "password must be at least 12 characters").max(200),
});
