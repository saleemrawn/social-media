import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, test } from 'vitest';
import { PASSWORD_HINT, PASSWORD_RULES_MESSAGE, SAME_PASSWORD_MESSAGE } from '@odin/shared';
import type {
  ChangeEmailRequest,
  ChangePasswordRequest,
  ChangeUsernameRequest,
  CurrentUser,
  EmailStatus,
} from '@odin/shared';
import { getSession } from '@/shared/api';
import { aCurrentUser, aMe, anAuthResponse } from '@/test/fixtures';
import { renderRoute } from '@/test/renderRoute';
import { apiError, server } from '@/test/server';

const ALICE = aCurrentUser();
const PASSWORD = 'Correct horse 1';
const NEW_PASSWORD = 'Battery staple 2';

const WRONG_PASSWORD = () =>
  apiError(400, 'VALIDATION_ERROR', 'Invalid request', {
    details: [{ field: 'currentPassword', message: 'Current password is incorrect' }],
  });

/** Answers `method path` with `respond`, recording each JSON body. */
function serve<B>(
  method: 'patch' | 'delete',
  path: string,
  respond: (body: B) => Response | Promise<Response>,
) {
  const bodies: B[] = [];
  server.use(
    http[method](`/api${path}`, async ({ request }) => {
      const body = (method === 'delete' ? undefined : await request.json()) as B;
      bodies.push(body);
      return respond(body);
    }),
  );
  return bodies;
}

async function renderAccount(user: CurrentUser = ALICE) {
  // Settings opens on Profile, which loads `GET /me`.
  server.use(http.get('/api/me', () => HttpResponse.json(aMe(user))));
  const events = userEvent.setup();
  renderRoute('/settings', { signedInAs: user });
  await events.click(await screen.findByRole('tab', { name: 'Account' }));
  return events;
}

const form = (name: string) => screen.getByRole('form', { name });
const field = (formName: string, label: string) =>
  within(form(formName)).getByLabelText(label, { exact: true });
const button = (formName: string, name: string) =>
  within(form(formName)).getByRole('button', { name });
const profileLink = () =>
  within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Profile' });

describe('Account settings', () => {
  describe('username', () => {
    test('is filled in with the current username', async () => {
      await renderAccount();

      expect(field('Username', 'Username')).toHaveValue('alice');
    });

    test('checks the fields before sending anything', async () => {
      const bodies = serve<ChangeUsernameRequest>('patch', '/me/username', () =>
        HttpResponse.json(ALICE),
      );
      const user = await renderAccount();

      await user.click(button('Username', 'Save'));

      expect(field('Username', 'Username')).toHaveAccessibleDescription(
        'This is already your username',
      );
      expect(field('Username', 'Current password')).toHaveAccessibleDescription(
        'Current password is required',
      );
      await user.clear(field('Username', 'Username'));
      await user.type(field('Username', 'Username'), 'a!');
      await user.click(button('Username', 'Save'));

      expect(field('Username', 'Username')).toHaveAccessibleDescription(
        'Username must be 3–15 characters',
      );
      expect(field('Username', 'Username')).toHaveFocus();
      expect(bodies).toEqual([]);
    });

    test('changes the username, and the Profile link follows', async () => {
      const bodies = serve<ChangeUsernameRequest>('patch', '/me/username', () =>
        HttpResponse.json(aCurrentUser({ username: 'alice_l' })),
      );
      const user = await renderAccount();
      await user.clear(field('Username', 'Username'));
      await user.type(field('Username', 'Username'), 'Alice_L');
      await user.type(field('Username', 'Current password'), PASSWORD);

      await user.click(button('Username', 'Save'));

      expect(await screen.findByText('Username changed')).toBeInTheDocument();
      expect(bodies).toEqual([{ username: 'Alice_L', currentPassword: PASSWORD }]);
      expect(field('Username', 'Username')).toHaveValue('alice_l');
      expect(field('Username', 'Current password')).toHaveValue('');
      expect(profileLink()).toHaveAttribute('href', '/alice_l');
    });

    test('shows a wrong current password and a taken name on their fields', async () => {
      serve<ChangeUsernameRequest>('patch', '/me/username', () => WRONG_PASSWORD());
      const user = await renderAccount();
      await user.clear(field('Username', 'Username'));
      await user.type(field('Username', 'Username'), 'bob');
      await user.type(field('Username', 'Current password'), 'nope-nope');

      await user.click(button('Username', 'Save'));

      await waitFor(() => {
        expect(field('Username', 'Current password')).toHaveAccessibleDescription(
          'Current password is incorrect',
        );
      });

      serve<ChangeUsernameRequest>('patch', '/me/username', () =>
        apiError(409, 'CONFLICT', 'Username is taken', {
          details: [{ field: 'username', message: 'That username is taken' }],
        }),
      );
      await user.click(button('Username', 'Save'));

      await waitFor(() => {
        expect(field('Username', 'Username')).toHaveAccessibleDescription('That username is taken');
      });
      expect(profileLink()).toHaveAttribute('href', '/alice');
    });
  });

  describe('email status', () => {
    test('marks a verified address', async () => {
      await renderAccount();

      const email = screen.getByRole('region', { name: 'Email' });
      expect(within(email).getByText('alice@example.com')).toBeInTheDocument();
      expect(within(email).getByText('Verified')).toBeInTheDocument();
      expect(within(email).queryByRole('button', { name: 'Resend email' })).toBeNull();
    });

    test('offers a resend for an unverified address', async () => {
      await renderAccount(aCurrentUser({ emailVerified: false }));

      const email = screen.getByRole('region', { name: 'Email' });
      expect(within(email).getByText('Unverified')).toBeInTheDocument();
      expect(within(email).getByRole('button', { name: 'Resend email' })).toBeInTheDocument();
    });

    test('shows a pending change with Resend and Cancel', async () => {
      await renderAccount(aCurrentUser({ pendingEmail: 'alice@new.example' }));

      const email = screen.getByRole('region', { name: 'Email' });
      expect(within(email).getByText('Verified')).toBeInTheDocument();
      expect(within(email).getByText('alice@new.example')).toBeInTheDocument();
      expect(within(email).getByRole('button', { name: 'Resend email' })).toBeInTheDocument();
      expect(within(email).getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    });

    test('cancels a pending change once the server has', async () => {
      let release!: () => void;
      const answered = new Promise<void>((resolve) => {
        release = resolve;
      });
      const calls = serve('delete', '/me/email/pending', async () => {
        await answered;
        return new HttpResponse(null, { status: 204 });
      });
      const user = await renderAccount(aCurrentUser({ pendingEmail: 'alice@new.example' }));

      await user.click(screen.getByRole('button', { name: 'Cancel' }));

      expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
      expect(screen.getByText('alice@new.example')).toBeInTheDocument();
      release();
      expect(await screen.findByText('Email change cancelled')).toBeInTheDocument();
      expect(screen.queryByText('alice@new.example')).toBeNull();
      expect(calls).toHaveLength(1);
    });

    test('keeps a pending change and shows a toast when cancelling fails', async () => {
      serve('delete', '/me/email/pending', () => apiError(500, 'INTERNAL_ERROR', 'Boom'));
      const user = await renderAccount(aCurrentUser({ pendingEmail: 'alice@new.example' }));

      await user.click(screen.getByRole('button', { name: 'Cancel' }));

      expect(await screen.findByText('Boom')).toBeInTheDocument();
      expect(screen.getByText('alice@new.example')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
    });
  });

  describe('email change', () => {
    test('checks the fields before sending anything', async () => {
      const bodies = serve<ChangeEmailRequest>('patch', '/me/email', () => HttpResponse.json({}));
      const user = await renderAccount();

      await user.click(button('Email', 'Change email'));

      expect(field('Email', 'New email')).toHaveAccessibleDescription('Email is required');
      expect(field('Email', 'Current password')).toHaveAccessibleDescription(
        'Current password is required',
      );
      await user.type(field('Email', 'New email'), ' Alice@Example.com ');
      await user.click(button('Email', 'Change email'));

      expect(field('Email', 'New email')).toHaveAccessibleDescription('This is already your email');
      expect(bodies).toEqual([]);
    });

    test('puts a verified account’s new address on hold until it is verified', async () => {
      const status: EmailStatus = {
        email: 'alice@example.com',
        pendingEmail: 'alice@new.example',
        emailVerified: true,
      };
      const bodies = serve<ChangeEmailRequest>('patch', '/me/email', () =>
        HttpResponse.json(status),
      );
      const user = await renderAccount();
      await user.type(field('Email', 'New email'), 'alice@new.example');
      await user.type(field('Email', 'Current password'), PASSWORD);

      await user.click(button('Email', 'Change email'));

      expect(
        await screen.findByText('Verification email sent to alice@new.example'),
      ).toBeInTheDocument();
      expect(bodies).toEqual([{ email: 'alice@new.example', currentPassword: PASSWORD }]);
      const email = screen.getByRole('region', { name: 'Email' });
      expect(within(email).getByText('alice@new.example')).toBeInTheDocument();
      expect(field('Email', 'New email')).toHaveValue('');
      expect(field('Email', 'Current password')).toHaveValue('');
    });

    test('replaces an unverified address at once, and the banner follows', async () => {
      serve<ChangeEmailRequest>('patch', '/me/email', () =>
        HttpResponse.json({
          email: 'alice@fixed.example',
          pendingEmail: null,
          emailVerified: false,
        } satisfies EmailStatus),
      );
      const user = await renderAccount(aCurrentUser({ emailVerified: false }));
      await user.type(field('Email', 'New email'), 'alice@fixed.example');
      await user.type(field('Email', 'Current password'), PASSWORD);

      await user.click(button('Email', 'Change email'));

      expect(
        await screen.findByText('Verification email sent to alice@fixed.example'),
      ).toBeInTheDocument();
      const banner = screen.getByRole('region', { name: 'Email verification' });
      expect(banner).toHaveTextContent('Verify alice@fixed.example to post and interact.');
    });

    test('shows a taken address on its field', async () => {
      serve<ChangeEmailRequest>('patch', '/me/email', () =>
        apiError(409, 'CONFLICT', 'Email is taken', {
          details: [{ field: 'email', message: 'That email is already in use' }],
        }),
      );
      const user = await renderAccount();
      await user.type(field('Email', 'New email'), 'bob@example.com');
      await user.type(field('Email', 'Current password'), PASSWORD);

      await user.click(button('Email', 'Change email'));

      await waitFor(() => {
        expect(field('Email', 'New email')).toHaveAccessibleDescription(
          'That email is already in use',
        );
      });
    });
  });

  describe('password change', () => {
    test('checks the fields before sending anything', async () => {
      const bodies = serve<ChangePasswordRequest>('patch', '/me/password', () =>
        HttpResponse.json(anAuthResponse()),
      );
      const user = await renderAccount();

      await user.click(button('Password', 'Change password'));

      expect(field('Password', 'Current password')).toHaveAccessibleDescription(
        'Current password is required',
      );
      await user.type(field('Password', 'Current password'), PASSWORD);
      await user.type(field('Password', 'New password'), PASSWORD);
      await user.type(field('Password', 'Confirm new password'), 'something else');
      await user.click(button('Password', 'Change password'));

      expect(field('Password', 'New password')).toHaveAccessibleDescription(SAME_PASSWORD_MESSAGE);
      expect(field('Password', 'Confirm new password')).toHaveAccessibleDescription(
        "Passwords don't match",
      );
      expect(bodies).toEqual([]);
    });

    test('refuses a weak new password, under a hint that gives the rules', async () => {
      const bodies = serve<ChangePasswordRequest>('patch', '/me/password', () =>
        HttpResponse.json(anAuthResponse()),
      );
      const user = await renderAccount();
      expect(field('Password', 'New password')).toHaveAccessibleDescription(
        `${PASSWORD_HINT}, different from your current one`,
      );

      await user.type(field('Password', 'Current password'), PASSWORD);
      await user.type(field('Password', 'New password'), 'all lowercase 1');
      await user.type(field('Password', 'Confirm new password'), 'all lowercase 1');
      await user.click(button('Password', 'Change password'));

      expect(field('Password', 'New password')).toHaveAccessibleDescription(PASSWORD_RULES_MESSAGE);
      expect(bodies).toEqual([]);
    });

    test('changes the password and takes the new session', async () => {
      const bodies = serve<ChangePasswordRequest>('patch', '/me/password', () =>
        HttpResponse.json(anAuthResponse({ accessToken: 'after-password-change' })),
      );
      const user = await renderAccount();
      await user.type(field('Password', 'Current password'), PASSWORD);
      await user.type(field('Password', 'New password'), NEW_PASSWORD);
      await user.type(field('Password', 'Confirm new password'), NEW_PASSWORD);

      await user.click(button('Password', 'Change password'));

      expect(
        await screen.findByText('Password changed. Other devices were signed out'),
      ).toBeInTheDocument();
      expect(bodies).toEqual([{ currentPassword: PASSWORD, newPassword: NEW_PASSWORD }]);
      expect(getSession()?.accessToken).toBe('after-password-change');
      expect(field('Password', 'Current password')).toHaveValue('');
      expect(field('Password', 'New password')).toHaveValue('');
      expect(field('Password', 'Confirm new password')).toHaveValue('');
    });

    test('shows a wrong current password on its field and keeps the session', async () => {
      serve<ChangePasswordRequest>('patch', '/me/password', () => WRONG_PASSWORD());
      const user = await renderAccount();
      const before = getSession();
      await user.type(field('Password', 'Current password'), 'nope-nope');
      await user.type(field('Password', 'New password'), NEW_PASSWORD);
      await user.type(field('Password', 'Confirm new password'), NEW_PASSWORD);

      await user.click(button('Password', 'Change password'));

      await waitFor(() => {
        expect(field('Password', 'Current password')).toHaveAccessibleDescription(
          'Current password is incorrect',
        );
      });
      expect(field('Password', 'Current password')).toHaveFocus();
      expect(getSession()).toBe(before);
    });
  });
});
