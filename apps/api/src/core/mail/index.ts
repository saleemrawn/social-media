export {
  sendMail,
  sendMailSafely,
  setMailTransport,
  type AddressedMail,
  type MailTransport,
  type OutgoingMail,
} from './mailer.js';
export { formatDuration, passwordChangedEmail, passwordResetEmail } from './templates.js';
