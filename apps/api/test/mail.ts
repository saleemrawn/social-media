import {
  setMailTransport,
  type AddressedMail,
  type MailTransport,
} from '../src/core/mail/index.js';

const RESET_TOKEN_PATTERN = /\/reset-password\?token=([\w-]+)/;

let outbox: readonly AddressedMail[] = [];

/**
 * Records each message instead of delivering it. It records synchronously, so mail the API
 * sends without awaiting it is already here when the response arrives.
 */
const captureTransport: MailTransport = {
  sendMail(mail) {
    outbox = [...outbox, mail];
    return Promise.resolve();
  },
};

/** Empties the outbox and routes all mail into it. `setup.ts` calls this before every test. */
export function installMailCapture(): void {
  outbox = [];
  setMailTransport(captureTransport);
}

/** Every message sent since the current test started, oldest first. */
export function sentMail(): readonly AddressedMail[] {
  return outbox;
}

/** The raw token in a password reset email's link. */
export function resetTokenFrom(mail: AddressedMail): string {
  const token = RESET_TOKEN_PATTERN.exec(mail.text)?.[1];
  if (!token) throw new Error(`No reset link in mail "${mail.subject}"`);
  return token;
}
