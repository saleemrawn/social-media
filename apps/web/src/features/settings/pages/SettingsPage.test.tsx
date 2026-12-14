import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, test } from 'vitest';
import { AVATAR_MAX_BYTES, BIO_MAX_LENGTH } from '@odin/shared';
import type { CurrentUser, Me, UpdateMeRequest } from '@odin/shared';
import { aCurrentUser, aMe } from '@/test/fixtures';
import { renderRoute } from '@/test/renderRoute';
import { apiError, server } from '@/test/server';

const ALICE = aCurrentUser();
const NEW_AVATAR = '/uploads/avatars/alice-new.webp';
const OLD_AVATAR = '/uploads/avatars/alice-old.webp';

/** Answers `GET /me`, counting the requests it gets. */
function serveMe(me: Me = aMe()) {
  const calls = { count: 0 };
  server.use(
    http.get('/api/me', () => {
      calls.count += 1;
      return HttpResponse.json(me);
    }),
  );
  return calls;
}

/** Answers `PATCH /me` with `respond`, recording each body. */
function servePatchMe(respond: (body: UpdateMeRequest) => Response) {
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

/** Answers `PUT /me/avatar` with `respond`, recording each raw multipart body. */
function serveAvatarUpload(respond: () => Response | Promise<Response>) {
  const bodies: string[] = [];
  server.use(
    http.put('/api/me/avatar', async ({ request }) => {
      // Read as text: see test/multipart.ts.
      bodies.push(await request.text());
      return respond();
    }),
  );
  return bodies;
}

async function renderSettings(user: CurrentUser = ALICE, me: Me = aMe(user)) {
  const calls = serveMe(me);
  const result = renderRoute('/settings', { signedInAs: user });
  await screen.findByRole('heading', { level: 1, name: 'Settings' });
  return { ...result, meCalls: calls };
}

const displayNameField = () => screen.findByLabelText('Display name');
const bioField = () => screen.getByLabelText('Bio');
const saveButton = () => screen.getByRole('button', { name: 'Save' });
const avatarInput = () => screen.getByLabelText('Choose avatar image');
const changeAvatar = () => screen.getByRole('button', { name: 'Change avatar' });
const removeAvatar = () => screen.queryByRole('button', { name: 'Remove avatar' });
const avatarSources = (name: string) =>
  screen.getAllByRole('img', { name }).map((avatar) => avatar.getAttribute('src'));

const aPng = () => new File(['png-bytes'], 'me.png', { type: 'image/png' });

describe('SettingsPage', () => {
  test('opens on the Profile tab with the form filled in from the server', async () => {
    await renderSettings();

    expect(screen.getByRole('tab', { name: 'Profile' })).toHaveAttribute('aria-selected', 'true');
    expect(await displayNameField()).toHaveValue('Alice Liddell');
    expect(bioField()).toHaveValue('Curious about everything.');
  });

  test('has Profile, Account and Privacy tabs, reachable with the arrow keys', async () => {
    server.use(
      http.get('/api/me/blocks', () => HttpResponse.json({ items: [], nextCursor: null })),
    );
    await renderSettings();
    const user = userEvent.setup();

    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Profile',
      'Account',
      'Privacy',
    ]);
    screen.getByRole('tab', { name: 'Profile' }).focus();
    await user.keyboard('{ArrowLeft}');

    expect(screen.getByRole('tab', { name: 'Privacy' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('switch', { name: 'Private account' })).toBeInTheDocument();
  });

  test('offers Try again when the profile fails to load', async () => {
    serveMe();
    server.use(http.get('/api/me', () => apiError(500, 'INTERNAL_ERROR', 'Boom'), { once: true }));
    const user = userEvent.setup();
    renderRoute('/settings', { signedInAs: ALICE });

    await user.click(await screen.findByRole('button', { name: 'Try again' }));

    expect(await displayNameField()).toHaveValue('Alice Liddell');
  });

  describe('profile form', () => {
    test('counts the characters left in the bio, ignoring surrounding spaces', async () => {
      const user = userEvent.setup();
      await renderSettings(ALICE, aMe({ bio: '' }));
      await displayNameField();

      expect(bioField()).toHaveAccessibleDescription(`${BIO_MAX_LENGTH} characters left`);
      await user.type(bioField(), '  Hi 😀  ');

      expect(bioField()).toHaveAccessibleDescription(`${BIO_MAX_LENGTH - 4} characters left`);
    });

    test('checks the fields before sending anything', async () => {
      const bodies = servePatchMe(() => HttpResponse.json(aMe()));
      const user = userEvent.setup();
      await renderSettings();
      await user.clear(await displayNameField());
      await user.click(bioField());
      await user.paste('a'.repeat(BIO_MAX_LENGTH + 1));

      await user.click(saveButton());

      expect(await displayNameField()).toHaveAccessibleDescription('Display name is required');
      expect(await displayNameField()).toHaveFocus();
      expect(bioField()).toHaveAccessibleDescription(
        `Bio must be at most ${BIO_MAX_LENGTH} characters`,
      );
      expect(bodies).toEqual([]);
    });

    test('saves the profile, shows the saved values and updates the account block', async () => {
      const bodies = servePatchMe(() =>
        HttpResponse.json(aMe({ displayName: 'Alice L.', bio: 'Down the rabbit hole.' })),
      );
      const user = userEvent.setup();
      await renderSettings();
      await user.clear(await displayNameField());
      await user.type(await displayNameField(), '  Alice L.  ');
      await user.clear(bioField());
      await user.type(bioField(), 'Down the rabbit hole. ');

      await user.click(saveButton());

      expect(await screen.findByText('Profile saved')).toBeInTheDocument();
      expect(bodies).toEqual([{ displayName: '  Alice L.  ', bio: 'Down the rabbit hole. ' }]);
      expect(await displayNameField()).toHaveValue('Alice L.');
      expect(bioField()).toHaveValue('Down the rabbit hole.');
      expect(screen.getByText('Alice L.', { selector: 'span' })).toBeInTheDocument();
    });

    test("shows the server's validation error on its field", async () => {
      servePatchMe(() =>
        apiError(400, 'VALIDATION_ERROR', 'Invalid request', {
          details: [{ field: 'bio', message: 'Bio is not allowed' }],
        }),
      );
      const user = userEvent.setup();
      await renderSettings();
      await displayNameField();

      await user.click(saveButton());

      await waitFor(() => {
        expect(bioField()).toHaveAccessibleDescription('Bio is not allowed');
      });
      expect(bioField()).toHaveFocus();
    });

    test('keeps the text and shows a toast when saving fails otherwise', async () => {
      servePatchMe(() =>
        apiError(429, 'RATE_LIMITED', 'Too many requests', { headers: { 'Retry-After': '30' } }),
      );
      const user = userEvent.setup();
      await renderSettings();
      await user.type(await displayNameField(), '!');

      await user.click(saveButton());

      expect(await screen.findByText('Slow down — try again in 30 s')).toBeInTheDocument();
      expect(await displayNameField()).toHaveValue('Alice Liddell!');
    });
  });

  describe('avatar', () => {
    test('uploads a chosen image and shows it everywhere', async () => {
      const bodies = serveAvatarUpload(() =>
        HttpResponse.json(aCurrentUser({ avatarUrl: NEW_AVATAR })),
      );
      const user = userEvent.setup();
      await renderSettings();

      await user.upload(avatarInput(), aPng());

      expect(await screen.findByText('Avatar updated')).toBeInTheDocument();
      expect(bodies[0]).toContain('name="avatar"; filename="me.png"');
      expect(avatarSources('Alice Liddell')).toEqual([NEW_AVATAR, NEW_AVATAR]);
      expect(removeAvatar()).toBeInTheDocument();
    });

    test('refuses another type or a file over the limit without uploading', async () => {
      const bodies = serveAvatarUpload(() => HttpResponse.json(ALICE));
      // A user can pick any file by switching the picker to "All files".
      const user = userEvent.setup({ applyAccept: false });
      await renderSettings();

      await user.upload(avatarInput(), new File(['gif'], 'me.gif', { type: 'image/gif' }));
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Avatar must be a JPEG, PNG or WebP image',
      );

      const tooLarge = new File([new Uint8Array(AVATAR_MAX_BYTES + 1)], 'big.png', {
        type: 'image/png',
      });
      await user.upload(avatarInput(), tooLarge);
      expect(screen.getByRole('alert')).toHaveTextContent('Avatar must be at most 2 MB');
      expect(bodies).toEqual([]);
    });

    test("shows the server's rejection under the avatar", async () => {
      serveAvatarUpload(() =>
        apiError(400, 'VALIDATION_ERROR', 'Invalid request', {
          details: [{ field: 'avatar', message: 'Avatar image could not be read' }],
        }),
      );
      const user = userEvent.setup();
      await renderSettings();

      await user.upload(avatarInput(), aPng());

      expect(await screen.findByRole('alert')).toHaveTextContent('Avatar image could not be read');
    });

    test('shows a toast and keeps the avatar when the upload fails otherwise', async () => {
      serveAvatarUpload(() =>
        apiError(429, 'RATE_LIMITED', 'Too many requests', { headers: { 'Retry-After': '60' } }),
      );
      const user = userEvent.setup();
      await renderSettings(aCurrentUser({ avatarUrl: OLD_AVATAR }));

      await user.upload(avatarInput(), aPng());

      expect(await screen.findByText('Slow down — try again in 60 s')).toBeInTheDocument();
      expect(avatarSources('Alice Liddell')).toEqual([OLD_AVATAR, OLD_AVATAR]);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    test('disables the avatar buttons while an upload is in flight', async () => {
      let release = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      serveAvatarUpload(async () => {
        await held;
        return HttpResponse.json(aCurrentUser({ avatarUrl: NEW_AVATAR }));
      });
      const user = userEvent.setup();
      await renderSettings(aCurrentUser({ avatarUrl: OLD_AVATAR }));

      await user.upload(avatarInput(), aPng());

      await waitFor(() => {
        expect(changeAvatar()).toBeDisabled();
      });
      expect(removeAvatar()).toBeDisabled();
      release();
      expect(await screen.findByText('Avatar updated')).toBeInTheDocument();
      expect(changeAvatar()).toBeEnabled();
    });

    test('removes the avatar, falling back to initials', async () => {
      let deletes = 0;
      server.use(
        http.delete('/api/me/avatar', () => {
          deletes += 1;
          return new HttpResponse(null, { status: 204 });
        }),
      );
      const user = userEvent.setup();
      await renderSettings(aCurrentUser({ avatarUrl: OLD_AVATAR }));

      await user.click(removeAvatar() as HTMLElement);

      expect(await screen.findByText('Avatar removed')).toBeInTheDocument();
      expect(deletes).toBe(1);
      expect(avatarSources('Alice Liddell')).toEqual([null, null]);
      expect(removeAvatar()).not.toBeInTheDocument();
    });

    test('keeps the avatar and shows a toast when removing fails', async () => {
      server.use(http.delete('/api/me/avatar', () => apiError(500, 'INTERNAL_ERROR', 'Boom')));
      const user = userEvent.setup();
      await renderSettings(aCurrentUser({ avatarUrl: OLD_AVATAR }));

      await user.click(removeAvatar() as HTMLElement);

      expect(await screen.findByText('Boom')).toBeInTheDocument();
      expect(avatarSources('Alice Liddell')).toEqual([OLD_AVATAR, OLD_AVATAR]);
    });

    test('offers no Remove without an avatar', async () => {
      await renderSettings();

      expect(changeAvatar()).toBeInTheDocument();
      expect(removeAvatar()).not.toBeInTheDocument();
    });
  });
});
