import { NextResponse } from "next/server";
import { version } from "../../../../../package.json";

export async function GET() {
  return NextResponse.json({
    status: "healthy",
    timestamp: new Date().toISOString(),
    service: "telcoqualify-core",
    // Single source of truth: package.json (SemVer). Previously this was a
    // hardcoded "1.0.0" that silently drifted from the actual release.
    version,
    uptimeSeconds: process.uptime(),
  });
}
