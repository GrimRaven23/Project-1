import { NextRequest, NextResponse } from "next/server";
import { DatabaseRepository } from "@/core/storage/database";
import { devOnlyGuard } from "@/lib/dev/dev-guard";

/**
 * GET /api/dev/personas — list the seeded local personas for the dev role switcher.
 *
 * DEVELOPMENT ONLY. Returns a 403 in production (see devOnlyGuard).
 * Only non-secret fields are exposed; password hashes never leave the server.
 *
 * SECURITY: filtered to @example.test fixtures — the real bootstrap
 * administrator (storage/database.ts) must never appear in the demo
 * quick-login panel or any client bundle.
 */
export async function GET(_request: NextRequest) {
  const blocked = devOnlyGuard();
  if (blocked) return blocked;

  const personas = (await DatabaseRepository.getUsers())
    .filter((u) => u.isActive !== false && u.email.endsWith("@example.test"))
    .map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      department: u.department
    }));

  return NextResponse.json({ data: personas });
}
