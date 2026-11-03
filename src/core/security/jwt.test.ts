import { describe, it, expect, afterEach } from "vitest";
import { JwtService, TokenPayload } from "./jwt";

/**
 * Executes the security contract of the session layer instead of leaving it
 * as code-inspection:
 *   - production FAILS LOUD when JWT_SECRET is missing or shorter than 32 chars
 *   - development uses the documented fallback secret (never in production)
 *   - tokens are HS256-signed, verifiable, and tamper-rejected
 *   - the session cookie is HttpOnly + SameSite=Lax, with Secure in production
 */

const ORIGINAL = {
  NODE_ENV: process.env.NODE_ENV,
  JWT_SECRET: process.env.JWT_SECRET,
};

/** NODE_ENV is read-only in Next's type augmentation; assign through a cast. */
function setEnv(key: "NODE_ENV" | "JWT_SECRET", value: string | undefined): void {
  const env = process.env as Record<string, string | undefined>;
  if (value === undefined) delete env[key];
  else env[key] = value;
}

afterEach(() => {
  setEnv("NODE_ENV", ORIGINAL.NODE_ENV);
  setEnv("JWT_SECRET", ORIGINAL.JWT_SECRET);
});

const actor: TokenPayload = {
  id: "USR-JWT-TEST",
  email: "jwt-test@example.test",
  name: "JWT Test",
  role: "COMMERCIAL_AGENT",
  department: "B2B Sales",
};

describe("JWT secret fail-loud policy", () => {
  it("refuses to sign when JWT_SECRET is missing in production", () => {
    setEnv("NODE_ENV", "production");
    setEnv("JWT_SECRET", undefined);
    expect(() => JwtService.signToken(actor as any)).toThrow(
      /JWT_SECRET environment variable is missing in production/
    );
  });

  it("refuses a JWT_SECRET shorter than 32 characters in production", () => {
    setEnv("NODE_ENV", "production");
    setEnv("JWT_SECRET", "too-short-secret");
    expect(() => JwtService.signToken(actor as any)).toThrow(
      /at least 32 characters in production/
    );
  });

  it("signs and verifies outside production, and rejects tampered tokens", () => {
    setEnv("NODE_ENV", "development");
    setEnv("JWT_SECRET", undefined);

    const token = JwtService.signToken(actor as any);
    const payload = JwtService.verifyToken(token);
    expect(payload?.id).toBe(actor.id);
    expect(payload?.email).toBe(actor.email);

    // Any mutation of the token must fail verification (returns null, never throws).
    expect(JwtService.verifyToken(`${token}tampered`)).toBeNull();
    expect(JwtService.verifyToken("not-a-jwt")).toBeNull();
    expect(JwtService.verifyToken("")).toBeNull();
  });
});

describe("auth cookie flags", () => {
  it("is HttpOnly + SameSite=Lax in development, without Secure", () => {
    setEnv("NODE_ENV", "development");
    const cookie = JwtService.createAuthCookie("token-value");
    expect(cookie).toContain("telco_token=token-value");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Path=/");
    expect(cookie).not.toContain("Secure");
  });

  it("adds the Secure attribute in production", () => {
    setEnv("NODE_ENV", "production");
    const cookie = JwtService.createAuthCookie("token-value");
    expect(cookie).toContain("; Secure");
    expect(cookie).toContain("HttpOnly");
  });

  it("clears the cookie with an epoch expiry on logout", () => {
    const cleared = JwtService.clearAuthCookie();
    expect(cleared).toContain("Max-Age=0");
    expect(cleared).toContain("Expires=Thu, 01 Jan 1970");
    expect(cleared).toContain("HttpOnly");
  });
});
