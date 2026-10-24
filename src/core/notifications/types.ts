/**
 * Notification domain types.
 *
 * Domain code calls notify(recipient, event) — it never touches SMTP or any
 * transport directly. Channels (email, in-app, future enterprise messaging)
 * subscribe behind the notifier.
 */

import type { User, TelecomDomain } from "../domain/types";

export type NotificationEventType =
  | "EXPERT_REQUEST_CREATED"
  | "EXPERT_RESPONSE_RECEIVED"
  | "CASE_ASSIGNED"
  | "USER_INVITED"
  | "PASSWORD_RESET";

/**
 * Event payloads. Deliberately small: subject-generating fields only.
 * Never put internalNotes / SECURITY_SENSITIVE content in a notification.
 */
export type NotificationEvent =
  | {
      type: "EXPERT_REQUEST_CREATED";
      caseId: string;
      caseNumber: string;
      customerName: string;
      domain: TelecomDomain;
      questionTitle: string;
      priority: string;
      requestedByUserName: string;
      requestedDeadline?: string;
    }
  | {
      type: "EXPERT_RESPONSE_RECEIVED";
      caseId: string;
      caseNumber: string;
      customerName: string;
      domain: TelecomDomain;
      questionTitle: string;
      expertUserName: string;
      /** Client-safe recommendation only — never internalNotes. */
      clientSafeRecommendation: string;
    }
  | {
      type: "CASE_ASSIGNED";
      caseId: string;
      caseNumber: string;
      customerName: string;
      title: string;
      assignedByUserName: string;
    }
  | {
      type: "USER_INVITED";
      email: string;
      role: string;
      invitedByUserName: string;
      /** Absolute URL the invitee must open. */
      acceptUrl: string;
    }
  | {
      type: "PASSWORD_RESET";
      email: string;
      resetUrl: string;
      expiresAt: string;
    };

/** A rendered message, transport-independent. */
export interface RenderedNotification {
  type: NotificationEventType;
  to: string;
  toUserId: string;
  subject: string;
  text: string;
  link?: string;
}

/** A notification transport. Implementations must never throw upward. */
export interface NotificationChannel {
  readonly name: string;
  send(rendered: RenderedNotification): Promise<{ ok: boolean; detail?: string }>;
}

export type NotificationLanguage = "fr" | "en";

export interface NotifyOptions {
  lang?: NotificationLanguage;
}
