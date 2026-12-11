import type { Page } from '@playwright/test';

// Chrome puts a space before the comma: the unread text is a separate, visually hidden span.
export const UNREAD_LINK = /^Notifications ?, (\d+) unread$/;

/** The unread count the Notifications nav link announces (0 when it has no badge). */
export async function unreadCount(page: Page): Promise<number> {
  const link = page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: /^Notifications/ });
  const match = /(\d+) unread/.exec((await link.textContent()) ?? '');
  return match ? Number(match[1]) : 0;
}
