import { createTransport } from 'nodemailer';
import { config } from '../config.js';

/** A message as a feature builds it; `sendMail` adds the sender. */
export interface OutgoingMail {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

export interface AddressedMail extends OutgoingMail {
  readonly from: string;
}

/** What `sendMail` needs from a transport. A nodemailer transporter fits; tests install a stub. */
export interface MailTransport {
  sendMail(mail: AddressedMail): Promise<unknown>;
}

/** SMTP from config: Mailpit in dev (spec section 13). Nodemailer connects on the first send. */
function createSmtpTransport(): MailTransport {
  const { host, port, secure, user, pass } = config.smtp;
  return createTransport({
    host,
    port,
    secure,
    ...(user ? { auth: { user, pass: pass ?? '' } } : {}),
  });
}

let transport: MailTransport = createSmtpTransport();

/** Replaces the transport every later send uses. Tests install a capturing one. */
export function setMailTransport(next: MailTransport): void {
  transport = next;
}

/** Sends from `MAIL_FROM`. The transport is called before this returns, not after an await. */
export async function sendMail(mail: OutgoingMail): Promise<void> {
  await transport.sendMail({ ...mail, from: config.mailFrom });
}

/**
 * Sends without ever rejecting: a failure is logged. Mail goes out after the action has
 * committed, so a broken SMTP server must not fail the request. Callers don't await it
 * (`void sendMailSafely(...)`), so response time doesn't depend on delivery.
 */
export async function sendMailSafely(purpose: string, mail: OutgoingMail): Promise<void> {
  try {
    await sendMail(mail);
  } catch (error) {
    console.error(`[mail] ${purpose} failed`, error);
  }
}
