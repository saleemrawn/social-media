import type { OutgoingMail } from './mailer.js';

const MS_PER_MINUTE = 60 * 1000;
const MINUTES_PER_HOUR = 60;

const HTML_ESCAPES: Readonly<Record<string, string>> = Object.freeze({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
});

/** Enough for text and double-quoted attributes, which is all the templates use. */
function escapeHtml(value: string): string {
  return value.replace(/[&<>"]/g, (char) => HTML_ESCAPES[char] ?? char);
}

function plural(count: number, unit: string): string {
  return `${count} ${unit}${count === 1 ? '' : 's'}`;
}

/** A token lifetime for an email: "30 minutes", "24 hours". Rounds to whole minutes, at least 1. */
export function formatDuration(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / MS_PER_MINUTE));
  if (minutes % MINUTES_PER_HOUR === 0) return plural(minutes / MINUTES_PER_HOUR, 'hour');
  return plural(minutes, 'minute');
}

/** One paragraph of an email: plain text, or HTML built from escaped values. */
interface Paragraph {
  readonly text: string;
  readonly html: string;
}

function paragraph(text: string): Paragraph {
  return { text, html: escapeHtml(text) };
}

function linkParagraph(url: string): Paragraph {
  const href = escapeHtml(url);
  return { text: url, html: `<a href="${href}">${href}</a>` };
}

function compose(to: string, subject: string, paragraphs: readonly Paragraph[]): OutgoingMail {
  return {
    to,
    subject,
    text: `${paragraphs.map((p) => p.text).join('\n\n')}\n`,
    html: `<!DOCTYPE html>\n<html><body>\n${paragraphs.map((p) => `<p>${p.html}</p>`).join('\n')}\n</body></html>\n`,
  };
}

export interface PasswordResetEmailInput {
  readonly to: string;
  readonly username: string;
  readonly link: string;
  readonly expiresInMs: number;
}

/** The reset link (spec 5.9): the username, the link and its expiry. */
export function passwordResetEmail(input: PasswordResetEmailInput): OutgoingMail {
  return compose(input.to, 'Reset your Odin password', [
    paragraph(`Hi @${input.username},`),
    paragraph(
      'We received a request to reset the password for your Odin account. Use this link to choose a new one:',
    ),
    linkParagraph(input.link),
    paragraph(`This link expires in ${formatDuration(input.expiresInMs)} and works only once.`),
    paragraph("If you didn't request this, ignore this email — your password hasn't changed."),
  ]);
}

export interface PasswordChangedEmailInput {
  readonly to: string;
  readonly username: string;
}

/** Sent after a reset link was used (spec 5.9). */
export function passwordChangedEmail(input: PasswordChangedEmailInput): OutgoingMail {
  return compose(input.to, 'Your Odin password was changed', [
    paragraph(`Hi @${input.username},`),
    paragraph(
      'The password for your Odin account was just reset, and every device was signed out.',
    ),
    paragraph("If this wasn't you, request a new reset link from the sign-in page straight away."),
  ]);
}

export interface EmailVerificationEmailInput {
  readonly to: string;
  readonly username: string;
  readonly link: string;
  readonly expiresInMs: number;
}

/** The verification link (spec 5.10): the username, the link and its expiry. */
export function emailVerificationEmail(input: EmailVerificationEmailInput): OutgoingMail {
  return compose(input.to, 'Verify your Odin email', [
    paragraph(`Hi @${input.username},`),
    paragraph('Confirm this email address for your Odin account with this link:'),
    linkParagraph(input.link),
    paragraph(`This link expires in ${formatDuration(input.expiresInMs)} and works only once.`),
    paragraph("If you didn't create an Odin account or request this change, ignore this email."),
  ]);
}

export interface EmailChangeRequestedEmailInput {
  /** The account's current address, which keeps working until the new one is verified. */
  readonly to: string;
  readonly username: string;
  readonly newEmail: string;
}

/** The notice to the old address when a verified account asks to change it (spec 5.10). */
export function emailChangeRequestedEmail(input: EmailChangeRequestedEmailInput): OutgoingMail {
  return compose(input.to, 'Your Odin email change', [
    paragraph(`Hi @${input.username},`),
    paragraph(
      `A change of your Odin email to ${input.newEmail} was requested. If this wasn't you, change your password.`,
    ),
    paragraph('Your current address keeps working until the new one is verified.'),
  ]);
}
