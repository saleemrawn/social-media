import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, test } from 'vitest';
import type { CurrentUser, Paginated, UpdateMeRequest, UserSummary } from '@odin/shared';
import { getSession } from '@/shared/api';
import { aCurrentUser, aMe } from '@/test/fixtures';
import { renderRoute } from '@/test/renderRoute';
import { apiError, server } from '@/test/server';

const ALICE = aCurrentUser();
const PRIVATE_ALICE = aCurrentUser({ isPrivate: true });

/** Answers `PATCH /me` with `respond`, recording each body. */
function servePatchMe(respond: (body: UpdateMeRequest) => Response | Promise<Response>) {
  const bodies: UpdateMeRequest[] = [];
  server.use(
    http.patch('/api/me', async ({ request }) => {
      const body = (await request.json()) as UpdateMeRequest;
      bodies.push(body);
      return respond(body);
    }),
  );
  return bodies;
}

/** `PATCH /me` as the API answers it: the user with the saved privacy. */
const savedPrivacy = (user: CurrentUser) => (body: UpdateMeRequest) =>
  HttpResponse.json(aMe({ ...user, isPrivate: body.isPrivate ?? user.isPrivate }));

async function renderPrivacy(user: CurrentUser = ALICE) {
  // Settings opens on Profile, which loads `GET /me`.
  server.use(
    http.get('/api/me', () => HttpResponse.json(aMe(user))),
    http.get('/api/me/blocks', () =>
      HttpResponse.json({ items: [], nextCursor: null } satisfies Paginated<UserSummary>),
    ),
  );
  const events = userEvent.setup();
  renderRoute('/settings', { signedInAs: user });
  await events.click(await screen.findByRole('tab', { name: 'Privacy' }));
  return events;
}

const privateSwitch = () => screen.getByRole('switch', { name: 'Private account' });
const publicDialog = () => screen.queryByRole('dialog', { name: 'Make your account public?' });

describe('Privacy settings', () => {
  test('has a Private account section and a Blocked accounts section', async () => {
    await renderPrivacy();

    expect(screen.getByRole('heading', { level: 2, name: 'Private account' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Blocked accounts' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'No blocked accounts' })).toBeInTheDocument();
  });

  test.each([
    ['public', ALICE, false],
    ['private', PRIVATE_ALICE, true],
  ])('shows a %s account’s switch as it is', async (_kind, user, isChecked) => {
    await renderPrivacy(user);

    expect(privateSwitch()).toHaveProperty('checked', isChecked);
    expect(privateSwitch()).toHaveAccessibleDescription(
      'Only people you approve can see your posts, replies and likes.',
    );
  });

  test('makes the account private at once and updates the session', async () => {
    const bodies = servePatchMe(savedPrivacy(ALICE));
    const user = await renderPrivacy();

    await user.click(privateSwitch());

    expect(await screen.findByText('Your account is now private')).toBeInTheDocument();
    expect(bodies).toEqual([{ isPrivate: true }]);
    expect(privateSwitch()).toBeChecked();
    expect(getSession()?.user.isPrivate).toBe(true);
    expect(publicDialog()).not.toBeInTheDocument();
  });

  test('disables the switch while saving', async () => {
    let respond: (response: Response) => void = () => undefined;
    servePatchMe(() => new Promise<Response>((resolve) => (respond = resolve)));
    const user = await renderPrivacy();

    await user.click(privateSwitch());

    await waitFor(() => expect(privateSwitch()).toBeDisabled());
    expect(privateSwitch()).not.toBeChecked();
    respond(HttpResponse.json(aMe({ ...ALICE, isPrivate: true })));
    await waitFor(() => expect(privateSwitch()).toBeEnabled());
    expect(privateSwitch()).toBeChecked();
  });

  test('asks before making the account public, and Cancel changes nothing', async () => {
    const bodies = servePatchMe(savedPrivacy(PRIVATE_ALICE));
    const user = await renderPrivacy(PRIVATE_ALICE);

    await user.click(privateSwitch());

    const dialog = publicDialog();
    expect(dialog).toHaveTextContent('Pending follow requests will be accepted.');
    await user.click(within(dialog!).getByRole('button', { name: 'Cancel' }));

    expect(publicDialog()).not.toBeInTheDocument();
    expect(privateSwitch()).toBeChecked();
    expect(bodies).toEqual([]);
  });

  test('makes the account public once confirmed', async () => {
    const bodies = servePatchMe(savedPrivacy(PRIVATE_ALICE));
    const user = await renderPrivacy(PRIVATE_ALICE);

    await user.click(privateSwitch());
    await user.click(within(publicDialog()!).getByRole('button', { name: 'Make public' }));

    expect(await screen.findByText('Your account is now public')).toBeInTheDocument();
    expect(bodies).toEqual([{ isPrivate: false }]);
    expect(publicDialog()).not.toBeInTheDocument();
    expect(privateSwitch()).not.toBeChecked();
    expect(getSession()?.user.isPrivate).toBe(false);
  });

  test('keeps the setting and shows a toast when saving fails', async () => {
    servePatchMe(() => apiError(500, 'INTERNAL_ERROR', 'Something broke'));
    const user = await renderPrivacy();

    await user.click(privateSwitch());

    expect(await screen.findByText('Something broke')).toBeInTheDocument();
    expect(privateSwitch()).not.toBeChecked();
    expect(privateSwitch()).toBeEnabled();
    expect(getSession()?.user.isPrivate).toBe(false);
  });
});
