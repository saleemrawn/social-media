export { appLink } from './links.js';
export {
  sendMail,
  sendMailSafely,
  setMailTransport,
  type AddressedMail,
  type MailTransport,
  type OutgoingMail,
} from './mailer.js';
export {
  emailVerificationEmail,
  formatDuration,
  passwordChangedEmail,
  passwordResetEmail,
} from './templates.js';
