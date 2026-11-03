import { NextRequest, NextResponse } from "next/server";
import { DatabaseRepository } from "@/core/storage/database";
import { ApiGuard } from "@/core/security/api-guard";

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
