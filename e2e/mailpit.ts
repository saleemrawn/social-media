import { expect } from '@playwright/test';
import type { APIRequestContext } from '@playwright/test';
import { E2E_MAIL_URL, E2E_WEB_URL } from './env';

/** The API sends mail without awaiting it (spec 5.9), so give it a moment to arrive. */
const MAIL_TIMEOUT_MS = 10_000;

interface MessageSummary {
  ID: string;
}

interface SearchResult {
  messages: MessageSummary[];
}

interface Message {
  Text: string;
}

async function latestMessageId(
  request: APIRequestContext,
  to: string,
  subject: string,
): Promise<string | undefined> {
  const response = await request.get(`${E2E_MAIL_URL}/api/v1/search`, {
    params: { query: `to:"${to}" subject:"${subject}"` },
  });
  expect(response.ok()).toBe(true);
  const { messages } = (await response.json()) as SearchResult;
  // Mailpit sorts by received date, newest first.
  return messages[0]?.ID;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * The app link (`{APP_URL}{path}?token=…`) in the newest email to `to` with `subject`, read
 * through Mailpit's REST API. Use a fresh address per test: the inbox outlives a single flow.
 */
export async function latestLinkTo(
  request: APIRequestContext,
  { to, subject, path }: { to: string; subject: string; path: string },
): Promise<string> {
  let id: string | undefined;
  await expect
    .poll(async () => (id = await latestMessageId(request, to, subject)), {
      message: `an email to ${to} with subject "${subject}"`,
      timeout: MAIL_TIMEOUT_MS,
    })
    .toBeDefined();

  const response = await request.get(`${E2E_MAIL_URL}/api/v1/message/${id}`);
  expect(response.ok()).toBe(true);
  const { Text } = (await response.json()) as Message;
  const link = new RegExp(`${escapeRegExp(`${E2E_WEB_URL}${path}`)}\\?token=[\\w-]+`).exec(Text);
  if (!link) throw new Error(`No ${path} link in the email to ${to}`);
  return link[0];
}
