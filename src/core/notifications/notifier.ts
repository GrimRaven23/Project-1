/**
 * notify(recipient, event, options) — the single notification entry point.
 *
 * Domain code requests notifications here; it never imports nodemailer,
 * knows SMTP settings, or enumerates channels. Channels are pluggable:
 *   - email (SMTP; Mailpit in development, approved relay in staging/production)
 *   - capture (tests / mail-disabled environments)
 *
 * Delivery failures are collected, never thrown: a broken relay must not roll
 * back a business transaction or surface a 500 to the user.
 */

import type { User } from "../domain/types";
import { resolveMailConfig } from "./email-config";
import { CaptureChannel, EmailChannel } from "./channels";
import { renderNotification } from "./templates";
import type {
  NotificationChannel,
  NotificationEvent,
  NotificationLanguage,
  RenderedNotification,
} from "./types";

let channels: NotificationChannel[] | null = null;

/** Builds the default channel set for the current environment (lazily). */
function getChannels(): NotificationChannel[] {
  if (channels) return channels;
  const config = resolveMailConfig();
  channels = config.enabled ? [new EmailChannel(config)] : [new CaptureChannel()];
  return channels;
}

/** Test hook: replace channels (pass [] to restore defaults). */
export function __setNotificationChannels(next: NotificationChannel[] | null): void {
  channels = next;
}

export interface NotifyResult {
  type: NotificationEvent["type"];
  to: string;
  subject: string;
  delivered: Array<{ channel: string; ok: boolean; detail?: string }>;
}

export async function notify(
  recipient: User | { id: string; email: string },
  event: NotificationEvent,
  options: { lang?: NotificationLanguage } = {}
): Promise<NotifyResult> {
  const lang: NotificationLanguage = options.lang ?? "fr";
  const principal: User = { id: recipient.id, email: recipient.email } as User;
  const rendered: RenderedNotification = renderNotification(principal, event, lang);

  const delivered: NotifyResult["delivered"] = [];
  for (const channel of getChannels()) {
    // Channels are documented as non-throwing, but one misbehaving channel
    // must not starve the others or propagate into the business flow.
    try {
      delivered.push({ channel: channel.name, ...(await channel.send(rendered)) });
    } catch (err) {
      delivered.push({
        channel: channel.name,
        ok: false,
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const failed = delivered.filter((d) => !d.ok);
  if (failed.length) {
    console.warn(
      `[TelcoQualify] notify(${event.type} -> ${rendered.to}) partial failure: ${failed
        .map((f) => `${f.channel}: ${f.detail}`)
        .join("; ")}`
    );
  }

  return { type: event.type, to: rendered.to, subject: rendered.subject, delivered };
}
