import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, test } from 'vitest';
import type { DeactivateRequest } from '@odin/shared';
import { getSession } from '@/shared/api';
import { aCurrentUser, aMe } from '@/test/fixtures';
import { renderRoute } from '@/test/renderRoute';
import { apiError, server } from '@/test/server';

const ALICE = aCurrentUser();
const PASSWORD = 'correct horse';

/** Answers `POST /me/deactivate` with `respond`, recording each body. */
function serveDeactivate(respond: () => Response | Promise<Response>) {
  const bodies: DeactivateRequest[] = [];
  server.use(
    http.post('/api/me/deactivate', async ({ request }) => {
      bodies.push((await request.json()) as DeactivateRequest);
      return respond();
    }),
  );
  return bodies;
}

const deactivated = () => new HttpResponse(null, { status: 204 });

async function renderAccount() {
  // Settings opens on Profile, which loads `GET /me`.
  server.use(http.get('/api/me', () => HttpResponse.json(aMe(ALICE))));
  const user = userEvent.setup();
  renderRoute('/settings', { signedInAs: ALICE });
  await user.click(await screen.findByRole('tab', { name: 'Account' }));
  return user;
}

const form = () => screen.getByRole('form', { name: 'Deactivate' });
const passwordField = () => within(form()).getByLabelText('Current password', { exact: true });
const deactivateButton = () => within(form()).getByRole('button', { name: 'Deactivate account' });
const dialog = () => screen.queryByRole('dialog', { name: 'Deactivate your account?' });

/** Types the password, submits and confirms in the dialog. */
async function deactivateWith(user: ReturnType<typeof userEvent.setup>, password: string) {
  await user.type(passwordField(), password);
  await user.click(deactivateButton());
  await user.click(within(dialog() as HTMLElement).getByRole('button', { name: 'Deactivate' }));
}

describe('Deactivate settings', () => {
  test('is the last section of the Account tab', async () => {
    await renderAccount();

    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings.at(-1)).toBe('Deactivate');
    expect(form()).toBeInTheDocument();
  });

  test('asks for the current password before anything else', async () => {
    const bodies = serveDeactivate(deactivated);
    const user = await renderAccount();

    await user.click(deactivateButton());

    expect(passwordField()).toHaveAccessibleDescription('Current password is required');
    expect(passwordField()).toHaveFocus();
    expect(dialog()).not.toBeInTheDocument();
    expect(bodies).toEqual([]);
  });

  test('sends nothing when the dialog is cancelled, and keeps the password', async () => {
    const bodies = serveDeactivate(deactivated);
    const user = await renderAccount();
    await user.type(passwordField(), PASSWORD);

    await user.click(deactivateButton());
    await user.click(within(dialog() as HTMLElement).getByRole('button', { name: 'Cancel' }));

    expect(dialog()).not.toBeInTheDocument();
    expect(passwordField()).toHaveValue(PASSWORD);
    expect(bodies).toEqual([]);
  });

  test('deactivates once confirmed and signs out', async () => {
    const bodies = serveDeactivate(deactivated);
    const user = await renderAccount();

    await deactivateWith(user, PASSWORD);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Log in to Odin' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Account deactivated')).toBeInTheDocument();
    expect(bodies).toEqual([{ currentPassword: PASSWORD }]);
    expect(getSession()).toBeNull();
  });

  test('shows a wrong current password on its field and stays signed in', async () => {
    serveDeactivate(() =>
      apiError(400, 'VALIDATION_ERROR', 'Invalid request', {
        details: [{ field: 'currentPassword', message: 'Current password is incorrect' }],
      }),
    );
    const user = await renderAccount();
    const before = getSession();

    await deactivateWith(user, 'nope-nope');

    await waitFor(() => {
      expect(passwordField()).toHaveAccessibleDescription('Current password is incorrect');
    });
    expect(passwordField()).toHaveFocus();
    expect(dialog()).not.toBeInTheDocument();
    expect(getSession()).toBe(before);
  });

  test('shows a toast and keeps the password when deactivating fails otherwise', async () => {
    serveDeactivate(() => apiError(500, 'INTERNAL_ERROR', 'Boom'));
    const user = await renderAccount();
    const before = getSession();

    await deactivateWith(user, PASSWORD);

    expect(await screen.findByText('Boom')).toBeInTheDocument();
    expect(passwordField()).toHaveValue(PASSWORD);
    expect(getSession()).toBe(before);
  });

  test('disables the button while the request is in flight', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    serveDeactivate(async () => {
      await held;
      return deactivated();
    });
    const user = await renderAccount();

    await deactivateWith(user, PASSWORD);

    await waitFor(() => {
      expect(deactivateButton()).toBeDisabled();
    });
    release();
    expect(await screen.findByText('Account deactivated')).toBeInTheDocument();
  });
});
