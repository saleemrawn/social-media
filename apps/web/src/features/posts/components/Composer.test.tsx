import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, test, vi } from 'vitest';
import type { CreatePostRequest, CurrentUser, PostDTO } from '@odin/shared';
import { POST_MAX_LENGTH } from '@odin/shared';
import { Providers } from '@/app/Providers';
import { setSession } from '@/shared/api';
import { aCurrentUser, anAuthResponse, aPost } from '@/test/fixtures';
import { apiError, server } from '@/test/server';
import { Composer } from './Composer';
import type { ComposerProps } from './Composer';

function renderComposer(user: CurrentUser = aCurrentUser(), replyTo?: ComposerProps['replyTo']) {
  // A settled session: no boot-time refresh.
  setSession(anAuthResponse({ user }));
  const onPosted = vi.fn<(post: PostDTO) => void>();
  render(
    <Providers>
      <Composer onPosted={onPosted} replyTo={replyTo} />
    </Providers>,
  );
  return { onPosted };
}

const textbox = () => screen.getByRole('textbox', { name: "What's happening?" });
const postButton = () => screen.getByRole('button', { name: 'Post' });

async function enter(text: string) {
  await userEvent.click(textbox());
  await userEvent.paste(text);
}

describe('Composer', () => {
  test('starts empty, with the full allowance and Post disabled', () => {
    renderComposer();

    expect(screen.getByRole('form', { name: 'New post' })).toBeInTheDocument();
    expect(textbox()).toHaveValue('');
    expect(textbox()).toHaveAccessibleDescription(`${POST_MAX_LENGTH} characters left`);
    expect(postButton()).toBeDisabled();
  });

  test('counts characters live, an emoji as one', async () => {
    renderComposer();

    await enter('hi 🦊');

    expect(textbox()).toHaveAccessibleDescription(`${POST_MAX_LENGTH - 4} characters left`);
    expect(postButton()).toBeEnabled();
  });

  test('keeps Post disabled for whitespace only', async () => {
    renderComposer();

    await enter('   \n ');

    expect(postButton()).toBeDisabled();
  });

  test('allows exactly the limit', async () => {
    renderComposer();

    await enter('a'.repeat(POST_MAX_LENGTH));

    expect(textbox()).toHaveAccessibleDescription('0 characters left');
    expect(postButton()).toBeEnabled();
  });

  test('disables Post and shows how far over the limit the text is', async () => {
    renderComposer();

    await enter('a'.repeat(POST_MAX_LENGTH + 2));

    expect(textbox()).toHaveAccessibleDescription('2 characters over');
    expect(postButton()).toBeDisabled();
  });

  test('is disabled with a hint while the email is unverified', () => {
    renderComposer(aCurrentUser({ emailVerified: false }));

    expect(textbox()).toBeDisabled();
    expect(postButton()).toBeDisabled();
    expect(textbox()).toHaveAccessibleDescription(
      `Verify your email to post — see the banner above. ${POST_MAX_LENGTH} characters left`,
    );
  });

  test('publishes the post, clears the text and hands the post on', async () => {
    const created = aPost({ id: 'new-post', content: 'Hello there' });
    let body: CreatePostRequest | undefined;
    server.use(
      http.post('/api/posts', async ({ request }) => {
        body = (await request.json()) as CreatePostRequest;
        return HttpResponse.json(created, { status: 201 });
      }),
    );
    const { onPosted } = renderComposer();

    await enter('Hello there');
    await userEvent.click(postButton());

    expect(await screen.findByText('Post published')).toBeVisible();
    expect(body).toEqual({ content: 'Hello there' });
    expect(onPosted).toHaveBeenCalledWith(created);
    expect(textbox()).toHaveValue('');
    expect(textbox()).toHaveFocus();
    expect(postButton()).toBeDisabled();
  });

  test("shows the server's content error inline and keeps the text", async () => {
    server.use(
      http.post('/api/posts', () =>
        apiError(400, 'VALIDATION_ERROR', 'Invalid input', {
          details: [{ field: 'content', message: 'Post must be at most 280 characters' }],
        }),
      ),
    );
    const { onPosted } = renderComposer();

    await enter('Hello');
    await userEvent.click(postButton());

    expect(await screen.findByText('Post must be at most 280 characters')).toBeVisible();
    expect(textbox()).toHaveAttribute('aria-invalid', 'true');
    expect(textbox()).toHaveFocus();
    expect(textbox()).toHaveValue('Hello');
    expect(onPosted).not.toHaveBeenCalled();
  });

  test('clears the inline error once the text changes', async () => {
    server.use(
      http.post('/api/posts', () =>
        apiError(400, 'VALIDATION_ERROR', 'Invalid input', {
          details: [{ field: 'content', message: 'Post cannot be empty' }],
        }),
      ),
    );
    renderComposer();
    await enter('Hello');
    await userEvent.click(postButton());
    await screen.findByText('Post cannot be empty');

    await userEvent.type(textbox(), '!');

    expect(screen.queryByText('Post cannot be empty')).not.toBeInTheDocument();
    expect(textbox()).not.toHaveAttribute('aria-invalid');
  });

  test('toasts any other failure and keeps the text', async () => {
    server.use(
      http.post('/api/posts', () =>
        apiError(403, 'EMAIL_NOT_VERIFIED', 'Verify your email address first'),
      ),
    );
    const { onPosted } = renderComposer();

    await enter('Hello');
    await userEvent.click(postButton());

    expect(await screen.findByText('Verify your email address for full access')).toBeVisible();
    expect(textbox()).toHaveValue('Hello');
    expect(postButton()).toBeEnabled();
    expect(onPosted).not.toHaveBeenCalled();
  });

  describe('as a reply box', () => {
    const REPLY_TO = { id: 'parent-post', username: 'bob' };
    const replyBox = () => screen.getByRole('textbox', { name: 'Reply to @bob' });
    const replyButton = () => screen.getByRole('button', { name: 'Reply' });

    test('is labelled as a reply to the author', () => {
      renderComposer(aCurrentUser(), REPLY_TO);

      expect(screen.getByRole('form', { name: 'Reply' })).toBeInTheDocument();
      expect(replyBox()).toHaveAttribute('placeholder', 'Post your reply');
      expect(replyButton()).toBeDisabled();
    });

    test('publishes the reply to the parent post and hands it on', async () => {
      const created = aPost({ id: 'new-reply', content: 'Nice', parentId: REPLY_TO.id });
      let body: CreatePostRequest | undefined;
      server.use(
        http.post('/api/posts', async ({ request }) => {
          body = (await request.json()) as CreatePostRequest;
          return HttpResponse.json(created, { status: 201 });
        }),
      );
      const { onPosted } = renderComposer(aCurrentUser(), REPLY_TO);

      await userEvent.click(replyBox());
      await userEvent.paste('Nice');
      await userEvent.click(replyButton());

      expect(await screen.findByText('Reply posted')).toBeVisible();
      expect(body).toEqual({ content: 'Nice', parentId: REPLY_TO.id });
      expect(onPosted).toHaveBeenCalledWith(created);
      expect(replyBox()).toHaveValue('');
      expect(replyBox()).toHaveFocus();
    });

    test('is disabled with a hint while the email is unverified', () => {
      renderComposer(aCurrentUser({ emailVerified: false }), REPLY_TO);

      expect(replyBox()).toBeDisabled();
      expect(replyButton()).toBeDisabled();
      expect(replyBox()).toHaveAccessibleDescription(
        `Verify your email to reply — see the banner above. ${POST_MAX_LENGTH} characters left`,
      );
    });
  });
});
