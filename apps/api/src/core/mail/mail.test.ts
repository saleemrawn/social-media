import { afterEach, describe, expect, test, vi } from 'vitest';
import { config } from '../config.js';
import {
  appLink,
  emailChangeRequestedEmail,
  emailVerificationEmail,
  formatDuration,
  passwordChangedEmail,
  passwordResetEmail,
  sendMail,
  sendMailSafely,
  setMailTransport,
  type AddressedMail,
  type OutgoingMail,
} from './index.js';

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

const MESSAGE: OutgoingMail = {
  to: 'ada@example.com',
  subject: 'Hello',
  text: 'Hello there',
  html: '<p>Hello there</p>',
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('formatDuration', () => {
  test.each([
    [30 * MINUTE_MS, '30 minutes'],
    [MINUTE_MS, '1 minute'],
    [90 * MINUTE_MS, '90 minutes'],
    [HOUR_MS, '1 hour'],
    [24 * HOUR_MS, '24 hours'],
    [10 * 1000, '1 minute'],
  ])('formats %i ms as "%s"', (ms, expected) => {
    expect(formatDuration(ms)).toBe(expected);
  });
});

describe('passwordResetEmail', () => {
  const mail = passwordResetEmail({
    to: 'ada@example.com',
    username: 'ada',
    link: 'http://localhost:5173/reset-password?token=abc_123-XYZ',
    expiresInMs: 30 * MINUTE_MS,
  });

  test('is addressed to the account and has a subject', () => {
    expect(mail.to).toBe('ada@example.com');
    expect(mail.subject).toBe('Reset your Odin password');
  });

  test.each(['text', 'html'] as const)(
    'the %s part has the username, link, expiry and ignore line',
    (part) => {
      const body = mail[part];
      expect(body).toContain('@ada');
      expect(body).toContain('http://localhost:5173/reset-password?token=abc_123-XYZ');
      expect(body).toContain('30 minutes');
      expect(body).toContain(
        "If you didn't request this, ignore this email — your password hasn't changed.",
      );
    },
  );

  test('escapes HTML in the values it interpolates', () => {
    const escaped = passwordResetEmail({
      to: 'ada@example.com',
      username: '<b>ada</b>',
      link: 'http://localhost:5173/reset-password?token=a&b="c"',
      expiresInMs: 30 * MINUTE_MS,
    });

    expect(escaped.html).toContain('@&lt;b&gt;ada&lt;/b&gt;');
    expect(escaped.html).toContain('token=a&amp;b=&quot;c&quot;');
    expect(escaped.html).not.toContain('<b>ada</b>');
  });
});

describe('passwordChangedEmail', () => {
  const mail = passwordChangedEmail({ to: 'ada@example.com', username: 'ada' });

  test('is addressed to the account with the spec subject', () => {
    expect(mail.to).toBe('ada@example.com');
    expect(mail.subject).toBe('Your Odin password was changed');
  });

  test.each(['text', 'html'] as const)('the %s part names the account', (part) => {
    expect(mail[part]).toContain('@ada');
    expect(mail[part]).toContain('password');
  });
});

describe('appLink', () => {
  test('builds a page URL on APP_URL with the token as a query parameter', () => {
    const url = new URL(appLink('/verify-email', 'abc_123-XYZ'));

    expect(url.origin).toBe(new URL(config.appUrl).origin);
    expect(url.pathname).toBe('/verify-email');
    expect(url.searchParams.get('token')).toBe('abc_123-XYZ');
  });
});

describe('emailVerificationEmail', () => {
  const mail = emailVerificationEmail({
    to: 'ada@example.com',
    username: 'ada',
    link: 'http://localhost:5173/verify-email?token=abc_123-XYZ',
    expiresInMs: 24 * HOUR_MS,
  });

  test('is addressed to the account and has a subject', () => {
    expect(mail.to).toBe('ada@example.com');
    expect(mail.subject).toBe('Verify your Odin email');
  });

  test.each(['text', 'html'] as const)(
    'the %s part has the username, link, expiry and ignore line',
    (part) => {
      const body = mail[part];
      expect(body).toContain('@ada');
      expect(body).toContain('http://localhost:5173/verify-email?token=abc_123-XYZ');
      expect(body).toContain('24 hours');
      expect(body).toContain(
        "If you didn't create an Odin account or request this change, ignore this email.",
      );
    },
  );

  test('escapes HTML in the values it interpolates', () => {
    const escaped = emailVerificationEmail({
      to: 'ada@example.com',
      username: '<b>ada</b>',
      link: 'http://localhost:5173/verify-email?token=a&b="c"',
      expiresInMs: 24 * HOUR_MS,
    });

    expect(escaped.html).toContain('@&lt;b&gt;ada&lt;/b&gt;');
    expect(escaped.html).toContain('token=a&amp;b=&quot;c&quot;');
    expect(escaped.html).not.toContain('<b>ada</b>');
  });
});

describe('emailChangeRequestedEmail', () => {
  const mail = emailChangeRequestedEmail({
    to: 'ada@example.com',
    username: 'ada',
    newEmail: 'ada.new@example.com',
  });

  test('is addressed to the old address and has a subject', () => {
    expect(mail.to).toBe('ada@example.com');
    expect(mail.subject).toBe('Your Odin email change');
  });

  test.each(['text', 'html'] as const)(
    'the %s part names the account and the new address',
    (part) => {
      const body = mail[part];
      expect(body).toContain('@ada');
      expect(body).toContain(
        "A change of your Odin email to ada.new@example.com was requested. If this wasn't you, change your password.",
      );
    },
  );

  test('escapes HTML in the values it interpolates', () => {
    const escaped = emailChangeRequestedEmail({
      to: 'ada@example.com',
      username: 'ada',
      newEmail: '"<b>x</b>"@example.com',
    });

    expect(escaped.html).toContain('&quot;&lt;b&gt;x&lt;/b&gt;&quot;@example.com');
    expect(escaped.html).not.toContain('<b>x</b>');
  });
});

describe('sendMail', () => {
  test('sends from MAIL_FROM through the installed transport', async () => {
    const sent: AddressedMail[] = [];
    setMailTransport({
      sendMail: (mail) => {
        sent.push(mail);
        return Promise.resolve();
      },
    });

    await sendMail(MESSAGE);

    expect(sent).toEqual([{ ...MESSAGE, from: config.mailFrom }]);
  });
});

describe('sendMailSafely', () => {
  test('logs a failed send instead of rejecting', async () => {
    const error = new Error('SMTP is down');
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    setMailTransport({ sendMail: () => Promise.reject(error) });

    await expect(sendMailSafely('test mail', MESSAGE)).resolves.toBeUndefined();

    expect(logged).toHaveBeenCalledWith('[mail] test mail failed', error);
  });

  test('logs a transport that throws synchronously', async () => {
    const error = new Error('bad transport');
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    setMailTransport({
      sendMail: () => {
        throw error;
      },
    });

    await expect(sendMailSafely('test mail', MESSAGE)).resolves.toBeUndefined();

    expect(logged).toHaveBeenCalledWith('[mail] test mail failed', error);
  });
});
