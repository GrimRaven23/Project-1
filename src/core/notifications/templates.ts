/**
 * Pure notification rendering: (recipient, event, lang) -> RenderedNotification.
 *
 * No transport, no side effects — which makes every workflow's notification
 * content unit-testable without sending mail.
 *
 * SECURITY: events carry only client-safe fields by construction (see types.ts).
 * Expert `internalNotes` are SECURITY_SENSITIVE and must never appear here.
 */

import type { User } from "../domain/types";
import type { NotificationEvent, NotificationLanguage, RenderedNotification } from "./types";

const COPY = {
  fr: {
    signature: "TelcoQualify Enterprise",
    deadline: "Échéance",
    openCase: "Ouvrir le dossier",
    openInvite: "Accepter l'invitation",
  },
  en: {
    signature: "TelcoQualify Enterprise",
    deadline: "Deadline",
    openCase: "Open case",
    openInvite: "Accept invitation",
  },
} as const;

/** Subject + body per event type. Kept deliberately short and factual. */
export function renderNotification(
  recipient: User,
  event: NotificationEvent,
  lang: NotificationLanguage = "fr",
  appBaseUrl: string = process.env.APP_URL ?? "http://localhost:3000"
): RenderedNotification {
  const t = COPY[lang];

  switch (event.type) {
    case "EXPERT_REQUEST_CREATED":
      return {
        type: event.type,
        to: recipient.email,
        toUserId: recipient.id,
        subject: `[${event.caseNumber}] ${lang === "fr" ? "Nouvelle demande d'expertise" : "New expert request"} — ${event.domain}`,
        text:
          `${event.requestedByUserName} ${lang === "fr" ? "a demandé votre avis sur" : "requested your review on"} ` +
          `${event.caseNumber} (${event.customerName}).\n\n` +
          `${lang === "fr" ? "Question" : "Question"}: ${event.questionTitle}\n` +
          `${lang === "fr" ? "Priorité" : "Priority"}: ${event.priority}\n` +
          (event.requestedDeadline
            ? `${t.deadline}: ${event.requestedDeadline.slice(0, 10)}\n`
            : "") +
          `\n${t.signature}`,
        link: `${appBaseUrl}/cases/${event.caseId}`,
      };

    case "EXPERT_RESPONSE_RECEIVED":
      return {
        type: event.type,
        to: recipient.email,
        toUserId: recipient.id,
        subject: `[${event.caseNumber}] ${lang === "fr" ? "Avis d'expert disponible" : "Expert recommendation ready"} — ${event.domain}`,
        text:
          `${event.expertUserName} ${lang === "fr" ? "a répondu sur" : "responded on"} ` +
          `${event.caseNumber} (${event.customerName}).\n\n` +
          `${lang === "fr" ? "Recommandation" : "Recommendation"}: ${event.clientSafeRecommendation}\n\n` +
          `${t.signature}`,
        link: `${appBaseUrl}/cases/${event.caseId}`,
      };

    case "CASE_ASSIGNED":
      return {
        type: event.type,
        to: recipient.email,
        toUserId: recipient.id,
        subject: `[${event.caseNumber}] ${lang === "fr" ? "Dossier attribué" : "Case assigned"} — ${event.customerName}`,
        text:
          `${event.assignedByUserName} ${lang === "fr" ? "vous a attribué" : "assigned you"} ` +
          `${event.caseNumber}: ${event.title}\n\n${t.signature}`,
        link: `${appBaseUrl}/cases/${event.caseId}`,
      };

    case "USER_INVITED":
      return {
        type: event.type,
        to: event.email,
        toUserId: "",
        subject:
          lang === "fr"
            ? "Invitation à TelcoQualify Enterprise"
            : "Invitation to TelcoQualify Enterprise",
        text:
          (lang === "fr"
            ? `${event.invitedByUserName} vous invite à rejoindre TelcoQualify Enterprise en tant que ${event.role}.\n\n`
            : `${event.invitedByUserName} invited you to join TelcoQualify Enterprise as ${event.role}.\n\n`) +
          `${t.openInvite}: ${event.acceptUrl}\n\n${t.signature}`,
        link: event.acceptUrl,
      };

    case "PASSWORD_RESET":
      return {
        type: event.type,
        to: event.email,
        toUserId: "",
        subject:
          lang === "fr" ? "Réinitialisation de votre mot de passe" : "Reset your password",
        text:
          (lang === "fr"
            ? `Demande de réinitialisation reçue. Ce lien expire le ${event.expiresAt}.\n\n`
            : `Reset request received. This link expires at ${event.expiresAt}.\n\n`) +
          `${event.resetUrl}\n\n${t.signature}`,
        link: event.resetUrl,
      };
  }
}
