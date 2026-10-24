/**
 * Environment-specific mail configuration.
 *
 * Development default: Mailpit on localhost (SMTP :1025, web UI :8025) —
 * no credentials required, nothing leaves the machine.
 * Staging/production: real SMTP relay via SMTP_* variables.
 *
 * SECURITY: credentials are read from the environment only, never hardcoded,
 * and never echoed back through an API. Validation FAILS LOUDLY in production
 * when mail is required but misconfigured; development degrades to Mailpit.
 */

import type { NotificationEvent, NotificationLanguage, RenderedNotification } from "./types";

export interface MailConfig {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  password?: string;
  from: string;
  /** false when the channel is deliberately disabled (env=0 or unset in dev). */
  enabled: boolean;
}

const intFromEnv = (value: string | undefined, fallback: number): number => {
  if (!value) return fallback;
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 && n <= 65535 ? n : fallback;
};

/**
 * Resolves and validates mail configuration for the current environment.
 * Throws with an actionable message when production mail is misconfigured —
 * silently defaulting production mail would mean nobody ever receives mail
 * and nobody finds out.
 */
export function resolveMailConfig(env: NodeJS.ProcessEnv = process.env): MailConfig {
  const nodeEnv = env.NODE_ENV ?? "development";
  const isProduction = nodeEnv === "production";

  // Explicit opt-out (used by unit tests and by operators who run no MTA).
  if (env.SMTP_DISABLED === "1" || env.SMTP_DISABLED === "true") {
    return { host: "", port: 0, secure: false, from: "", enabled: false };
  }

  const host =
    env.SMTP_HOST?.trim() ||
    // 127.0.0.1 rather than "localhost": skips the resolver entirely (some
    // Windows/dev environments stall on dns.lookup('localhost') — observed as
    // "DNS lookup for localhost timed out" with Mailpit otherwise reachable).
    (isProduction ? "" : "127.0.0.1");
  const port = intFromEnv(env.SMTP_PORT, isProduction ? 587 : 1025);
  const secure = env.SMTP_SECURE === "1" || env.SMTP_SECURE === "true" || port === 465;

  const from =
    env.SMTP_FROM?.trim() ||
    (isProduction ? "" : "TelcoQualify (Dev) <no-reply@telcoqualify.local>");

  if (isProduction) {
    const missing: string[] = [];
    if (!host) missing.push("SMTP_HOST");
    if (!from) missing.push("SMTP_FROM");
    if (missing.length) {
      throw new Error(
        `[TelcoQualify] Mail is misconfigured for production: missing ${missing.join(", ")}. ` +
          `Set them to your approved enterprise mail service (see .env.example).`
      );
    }
    // A relay that is not localhost normally needs credentials; require them
    // as a pair so a half-configured relay cannot silently accept anonymous
    // submissions nobody is authorized to make.
    const hasUser = Boolean(env.SMTP_USER?.trim());
    const hasPassword = Boolean(env.SMTP_PASSWORD);
    if (hasUser !== hasPassword) {
      throw new Error(
        "[TelcoQualify] Mail is misconfigured for production: SMTP_USER and SMTP_PASSWORD must be set together."
      );
    }
  }

  return {
    host,
    port,
    secure,
    user: env.SMTP_USER?.trim() || undefined,
    password: env.SMTP_PASSWORD || undefined,
    from,
    enabled: true,
  };
}

/** True when this environment is expected to deliver real mail. */
export function mailRequiredInThisEnv(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.SMTP_DISABLED !== "1" && env.SMTP_DISABLED !== "true" && env.NODE_ENV === "production";
}
