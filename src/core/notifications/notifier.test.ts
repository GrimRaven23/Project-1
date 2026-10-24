import { describe, it, expect, afterEach } from "vitest";
import { renderNotification } from "./templates";
import { resolveMailConfig, mailRequiredInThisEnv } from "./email-config";
import { CaptureChannel } from "./channels";
import { notify, __setNotificationChannels } from "./notifier";
import type { User } from "../domain/types";

/**
 * Notification tests.
 *
 * These cover the contract that matters: domain code calls notify(user, event)
 * and (a) renders correct, client-safe content in both languages, (b) never
 * leaks SECURITY_SENSITIVE expert notes, (c) never throws into the business
 * flow even when every channel fails, (d) mail config validation fails loudly
 * in production and defaults to Mailpit in development.
 *
 * No test sends real email — the capture channel stands in for SMTP.
 */

const specialist: User = {
  id: "USR-NET-TEST",
  name: "Network Expert (Test)",
  email: "network.expert@example.test",
  role: "NETWORK_EXPERT",
  department: "IP Network",
};

const commercial: User = {
  id: "USR-COMM-TEST",
  name: "Commercial Agent (Test)",
  email: "commercial@example.test",
  role: "COMMERCIAL_AGENT",
  department: "Sales",
};

const expertRequestEvent = {
  type: "EXPERT_REQUEST_CREATED" as const,
  caseId: "CASE-1",
  caseNumber: "CASE-2026-001",
  customerName: "AeroTech Solutions (Demo)",
  domain: "NETWORK_SDWAN" as const,
  questionTitle: "SD-WAN dual-link design review",
  priority: "HIGH",
  requestedByUserName: "Commercial Agent (Test)",
  requestedDeadline: "2026-11-01T00:00:00.000Z",
};

const expertResponseEvent = {
  type: "EXPERT_RESPONSE_RECEIVED" as const,
  caseId: "CASE-1",
  caseNumber: "CASE-2026-001",
  customerName: "AeroTech Solutions (Demo)",
  domain: "CYBERSECURITY_FIREWALL" as const,
  questionTitle: "Firewall renewal path",
  expertUserName: "Security Expert (Test)",
  clientSafeRecommendation: "Renew license, add IPS module.",
};

afterEach(() => {
  // Always restore default channels so suites cannot leak state.
  __setNotificationChannels(null);
  delete process.env.SMTP_DISABLED;
});

describe("notification rendering", () => {
  it("renders an expert-request notification in French with case context", () => {
    const r = renderNotification(specialist, expertRequestEvent, "fr");
    expect(r.to).toBe("network.expert@example.test");
    expect(r.subject).toContain("CASE-2026-001");
    expect(r.text).toContain("SD-WAN dual-link design review");
    expect(r.text).toContain("Commercial Agent (Test)");
    expect(r.text).toContain("HIGH");
    expect(r.link).toContain("/cases/CASE-1");
  });

  it("renders the same event in English", () => {
    const r = renderNotification(specialist, expertRequestEvent, "en");
    expect(r.subject).toContain("New expert request");
    expect(r.text).toContain("requested your review on");
  });

  it("renders an expert response to the commercial with the client-safe text", () => {
    const r = renderNotification(commercial, expertResponseEvent, "fr");
    expect(r.subject).toContain("Avis d'expert disponible");
    expect(r.text).toContain("Renew license, add IPS module.");
  });

  it("never renders SECURITY_SENSITIVE internal notes (structural guarantee)", () => {
    // The event type has no field for internalNotes — verify the contract in a
    // way that compiles: building an "evil" event with an extra key shows the
    // extra key is simply not part of the payload the renderer can read.
    const evil = { ...expertResponseEvent, internalNotes: "SECRET: vendor X topology" } as const;
    const rendered = renderNotification(commercial, evil as never, "fr");
    expect(rendered.text).not.toContain("SECRET");
    expect(rendered.text).not.toContain("internalNotes");
    expect(rendered.subject).not.toContain("SECRET");
  });

  it("renders an invitation with the accept URL", () => {
    const r = renderNotification(
      { ...commercial, email: "new.hire@example.test" },
      {
        type: "USER_INVITED",
        email: "new.hire@example.test",
        role: "COMMERCIAL_AGENT",
        invitedByUserName: "Admin (Demo)",
        acceptUrl: "http://localhost:3000/accept?token=abc",
      },
      "en"
    );
    expect(r.subject).toContain("Invitation");
    expect(r.text).toContain("http://localhost:3000/accept?token=abc");
  });
});

describe("mail configuration", () => {
  it("defaults to Mailpit in development (127.0.0.1:1025, no credentials)", () => {
    const cfg = resolveMailConfig({ NODE_ENV: "development" });
    expect(cfg.enabled).toBe(true);
    expect(cfg.host).toBe("127.0.0.1");
    expect(cfg.port).toBe(1025);
    expect(cfg.user).toBeUndefined();
    expect(cfg.password).toBeUndefined();
  });

  it("honours SMTP_* overrides", () => {
    const cfg = resolveMailConfig({
      NODE_ENV: "production",
      SMTP_HOST: "smtp.example.com",
      SMTP_PORT: "2525",
      SMTP_FROM: "noreply@example.com",
      SMTP_USER: "relay-user",
      SMTP_PASSWORD: "relay-pass",
    });
    expect(cfg.host).toBe("smtp.example.com");
    expect(cfg.port).toBe(2525);
    expect(cfg.user).toBe("relay-user");
  });

  it("FAILS production startup validation when SMTP_HOST is missing", () => {
    expect(() => resolveMailConfig({ NODE_ENV: "production" })).toThrow(/SMTP_HOST/);
  });

  it("rejects a half-configured credential pair in production", () => {
    expect(() =>
      resolveMailConfig({
        NODE_ENV: "production",
        SMTP_HOST: "smtp.example.com",
        SMTP_FROM: "noreply@example.com",
        SMTP_USER: "relay-user",
        // password missing
      })
    ).toThrow(/SMTP_USER and SMTP_PASSWORD must be set together/);
  });

  it("supports an explicit disable switch", () => {
    const cfg = resolveMailConfig({ NODE_ENV: "production", SMTP_DISABLED: "1" });
    expect(cfg.enabled).toBe(false);
    expect(mailRequiredInThisEnv({ NODE_ENV: "production", SMTP_DISABLED: "1" })).toBe(false);
  });
});

describe("notify() orchestration", () => {
  it("delivers through injected channels and reports the outcome", async () => {
    const capture = new CaptureChannel();
    __setNotificationChannels([capture]);

    const result = await notify(specialist, expertRequestEvent);
    expect(result.delivered).toEqual([{ channel: "capture", ok: true }]);
    expect(capture.sent).toHaveLength(1);
    expect(capture.sent[0].subject).toContain("CASE-2026-001");
  });

  it("never throws into the business flow when every channel fails", async () => {
    const broken = new CaptureChannel();
    broken.send = async () => {
      throw new Error("relay down");
    };
    __setNotificationChannels([broken]);

    const result = await notify(specialist, expertRequestEvent);
    expect(result.delivered[0].ok).toBe(false);
    expect(result.delivered[0].detail).toContain("relay down");
  });

  it("keeps delivering to healthy channels after a broken one", async () => {
    const broken = new CaptureChannel();
    broken.send = async () => {
      throw new Error("boom");
    };
    const healthy = new CaptureChannel();
    __setNotificationChannels([broken, healthy]);

    await notify(commercial, expertResponseEvent);
    expect(healthy.sent).toHaveLength(1);
  });
});
