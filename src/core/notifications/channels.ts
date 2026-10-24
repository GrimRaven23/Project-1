/**
 * Email channel (SMTP via nodemailer).
 *
 * Development default targets Mailpit on localhost:1025 — messages are
 * captured, never delivered, and visible at http://localhost:8025.
 *
 * SECURITY/ROBUSTNESS: send() NEVER throws upward. A dead mail relay must not
 * fail a business transaction (creating an expert request still succeeds); the
 * failure is returned as { ok: false } and logged for the operator.
 */

import type { MailConfig } from "./email-config";
import type { NotificationChannel, RenderedNotification } from "./types";

export class EmailChannel implements NotificationChannel {
  readonly name = "email";
  private config: MailConfig;
  private transporterPromise: Promise<any> | null = null;

  constructor(config: MailConfig) {
    this.config = config;
  }

  private async getTransporter(): Promise<any> {
    if (!this.transporterPromise) {
      this.transporterPromise = import("nodemailer").then((nodemailer) =>
        nodemailer.createTransport({
          host: this.config.host,
          port: this.config.port,
          secure: this.config.secure,
          auth: this.config.user
            ? { user: this.config.user, pass: this.config.password }
            : undefined,
          // Local relay (Mailpit) needs no TLS; otherwise log TLS warnings.
          ignoreTLS: this.config.host === "127.0.0.1" || this.config.host === "localhost",
          connectionTimeout: 10000,
          greetingTimeout: 10000,
        })
      );
    }
    return this.transporterPromise;
  }

  async send(rendered: RenderedNotification): Promise<{ ok: boolean; detail?: string }> {
    if (!this.config.enabled) return { ok: false, detail: "mail disabled by configuration" };
    try {
      const transport = await this.getTransporter();
      await transport.sendMail({
        from: this.config.from,
        to: rendered.to,
        subject: rendered.subject,
        text: rendered.text,
      });
      return { ok: true };
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      console.error(`[TelcoQualify] email send failed (${this.name} -> ${rendered.to}):`, detail);
      return { ok: false, detail };
    }
  }
}

/**
 * In-memory channel used by tests and as the graceful no-op when mail is
 * disabled. Records everything it is asked to send so assertions can inspect
 * rendered content without an SMTP server.
 */
export class CaptureChannel implements NotificationChannel {
  readonly name = "capture";
  sent: RenderedNotification[] = [];

  async send(rendered: RenderedNotification): Promise<{ ok: boolean; detail?: string }> {
    this.sent.push(rendered);
    return { ok: true };
  }

  clear(): void {
    this.sent = [];
  }
}
