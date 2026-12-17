import { test, expect } from "@playwright/test";
import { login, apiGet, ensureFixtures, ensurePersona, PERSONAS } from "./helpers";

/**
 * E2E JOURNEY 5 — Local email delivery through the SMTP catcher.
 *
 * Requirement: development email must be verifiable in a local mailbox.
 * The catcher (Mailpit) exposes http://localhost:8025 — documented in README §4b.
 *
 * The test SKIPS (never silently passes) when the catcher is not reachable,
 * so CI without Mailpit stays green while local runs still prove delivery.
 */

const CATCHER_URL = process.env.MAILPIT_URL ?? "http://localhost:8025";

interface MailpitList {
  total: number;
  messages: Array<{ ID: string; Subject: string; Created: string }>;
}

async function catcherReachable(request: any): Promise<boolean> {
  try {
    const res = await request.get(`${CATCHER_URL}/api/v1/messages`, { timeout: 3000 });
    return res.ok();
  } catch {
    return false;
  }
}

test.describe("journey: local email (SMTP catcher)", () => {
  test("an expert request is captured in the local mailbox", async ({ page, request }) => {
    test.skip(
      !(await catcherReachable(request)),
      `SMTP catcher not reachable at ${CATCHER_URL} — start Mailpit (see README §4b)`
    );

    const before = (await (await request.get(`${CATCHER_URL}/api/v1/messages`)).json()) as MailpitList;

    // The notification fans out to the specialists of the requested domain.
    // No demo data is seeded, so the TELEPHONY specialist must exist before
    // the escalation is raised — otherwise the only recipient is the ROOT
    // administrator (admin@telcoqualify.local, which holds every permission)
    // and the "addressed to a journey persona" assertion below cannot hold.
    // Provisioned BEFORE the UI login so the page session stays commercial.
    await ensurePersona(page.request, PERSONAS.telephonyExpert);
    await login(page, PERSONAS.commercial);
    await ensureFixtures(page);
    const cases = await apiGet<{ data: Array<{ id: string; caseNumber: string }> }>(
      page,
      "/api/cases"
    );
    const target = cases.data[0];

    const post = await page.request.post(`/api/cases/${target.id}/expert-request`, {
      data: {
        domain: "TELEPHONY",
        questionTitle: `E2E Mail probe ${Date.now()}`,
        questionDetail: "Verifying the local email pipeline in an automated journey.",
        priority: "NORMAL",
      },
    });
    expect(post.status()).toBe(201);

    // Delivery is best-effort but fast against a local catcher — poll briefly.
    let after = before;
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 500));
      after = (await (await request.get(`${CATCHER_URL}/api/v1/messages`)).json()) as MailpitList;
      if (after.total > before.total) break;
    }

    expect(after.total, "a new message must be captured by the local mailbox").toBeGreaterThan(
      before.total
    );

    // The fan-out sends ONE email per recipient (the domain specialist, ROOT
    // — which passes every expertise check — and any admin), so "the newest
    // message" is not deterministic. Scan the messages this escalation
    // produced and require the journey persona among the recipients.
    const beforeIds = new Set(before.messages.map((m) => m.ID));
    const fresh = after.messages.filter((m) => !beforeIds.has(m.ID));
    expect(fresh.length, "a new message must be captured by the local mailbox").toBeGreaterThan(
      0
    );

    let specialist: any = null;
    for (const m of fresh) {
      const d = await (await request.get(`${CATCHER_URL}/api/v1/message/${m.ID}`)).json();
      const to = (d.To ?? []).map((t: any) => t.Address).join(",");
      if (to.includes("@example.test")) {
        specialist = d;
        break;
      }
    }
    expect(
      specialist,
      "the domain specialist must be notified at their @example.test address"
    ).toBeTruthy();
    // Correct case context in the subject…
    expect(specialist.Subject).toContain(target.caseNumber);
    // …and correctly encoded (no UTF-8 corruption of the French body).
    expect(String(specialist.Text ?? "")).not.toContain("\uFFFD");
  });
});
