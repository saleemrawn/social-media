import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, test, vi } from 'vitest';
import type { CreatePostRequest, CurrentUser, PostDTO } from '@odin/shared';
import { POST_IMAGE_ALT_MAX_LENGTH, POST_IMAGE_MAX_BYTES, POST_MAX_LENGTH } from '@odin/shared';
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

  describe('images', () => {
    const aPng = (name = 'a.png') => new File(['png-bytes'], name, { type: 'image/png' });
    const fileInput = () => screen.getByLabelText('Choose images');
    const addButton = () => screen.getByRole('button', { name: 'Add images' });
    const attached = () => screen.queryByRole('list', { name: 'Attached images' });
    const previews = () => within(attached() ?? document.body).queryAllByRole('listitem');

    /** Records each multipart body POST /posts receives, answering with `created`. */
    function servePost(created: PostDTO = aPost({ id: 'new-post' })) {
      const bodies: string[] = [];
      server.use(
        http.post('/api/posts', async ({ request }) => {
          bodies.push(await request.text());
          return HttpResponse.json(created, { status: 201 });
        }),
      );
      return bodies;
    }

    test('shows chosen images as previews, and an image alone enables Post', async () => {
      renderComposer();

      await userEvent.upload(fileInput(), [aPng('a.png'), aPng('b.png')]);

      expect(previews()).toHaveLength(2);
      expect(textbox()).toHaveValue('');
      expect(postButton()).toBeEnabled();
      expect(addButton()).toBeEnabled();
    });

    test('opens the file picker from the Add images button', async () => {
      renderComposer();
      const click = vi.spyOn(fileInput(), 'click');

      await userEvent.click(addButton());

      expect(click).toHaveBeenCalled();
    });

    test('refuses a file of another type inline and adds nothing', async () => {
      const user = userEvent.setup({ applyAccept: false });
      renderComposer();

      await user.upload(fileInput(), new File(['gif'], 'a.gif', { type: 'image/gif' }));

      expect(screen.getByRole('alert')).toHaveTextContent('Images must be JPEG, PNG or WebP');
      expect(attached()).toBeNull();
      expect(postButton()).toBeDisabled();
    });

    test('refuses a file over the size limit', async () => {
      renderComposer();
      const big = new File([new Uint8Array(POST_IMAGE_MAX_BYTES + 1)], 'big.png', {
        type: 'image/png',
      });

      await userEvent.upload(fileInput(), big);

      expect(screen.getByRole('alert')).toHaveTextContent('Each image must be at most 5 MB');
      expect(attached()).toBeNull();
    });

    test('keeps the first four images and refuses the rest', async () => {
      renderComposer();

      await userEvent.upload(
        fileInput(),
        ['1', '2', '3', '4', '5'].map((n) => aPng(`${n}.png`)),
      );

      expect(previews()).toHaveLength(4);
      expect(screen.getByRole('alert')).toHaveTextContent('You can add up to 4 images');
      expect(addButton()).toBeDisabled();
    });

    test('removes an image, and Post needs text again once none is left', async () => {
      renderComposer();
      await userEvent.upload(fileInput(), [aPng('a.png'), aPng('b.png')]);

      await userEvent.click(screen.getByRole('button', { name: 'Remove image 1' }));
      expect(previews()).toHaveLength(1);
      await userEvent.click(screen.getByRole('button', { name: 'Remove image 1' }));

      expect(attached()).toBeNull();
      expect(postButton()).toBeDisabled();
    });

    test('describes an image in a dialog', async () => {
      renderComposer();
      await userEvent.upload(fileInput(), aPng());

      await userEvent.click(screen.getByRole('button', { name: 'Alt text for image 1' }));
      const dialog = screen.getByRole('dialog', { name: 'Describe image 1' });
      await userEvent.type(within(dialog).getByLabelText('Description'), 'A red fox');
      await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

      expect(screen.queryByRole('dialog')).toBeNull();
      expect(within(attached() as HTMLElement).getByAltText('A red fox')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Alt text for image 1' })).toHaveFocus();
    });

    test('keeps the description when the dialog is cancelled', async () => {
      renderComposer();
      await userEvent.upload(fileInput(), aPng());
      await userEvent.click(screen.getByRole('button', { name: 'Alt text for image 1' }));
      await userEvent.type(screen.getByLabelText('Description'), 'A red fox');

      await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

      expect(screen.queryByRole('dialog')).toBeNull();
      expect(within(attached() as HTMLElement).queryByAltText('A red fox')).toBeNull();
    });

    test('refuses a description over the limit', async () => {
      renderComposer();
      await userEvent.upload(fileInput(), aPng());
      await userEvent.click(screen.getByRole('button', { name: 'Alt text for image 1' }));
      const field = screen.getByLabelText('Description');

      await userEvent.click(field);
      await userEvent.paste('a'.repeat(POST_IMAGE_ALT_MAX_LENGTH + 1));

      expect(field).toHaveAccessibleDescription('Description must be at most 1000 characters');
      expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    });

    test('publishes the images and their descriptions as multipart, then clears them', async () => {
      const created = aPost({ id: 'new-post', content: 'Foxes' });
      const bodies = servePost(created);
      const { onPosted } = renderComposer();
      await enter('Foxes');
      await userEvent.upload(fileInput(), [aPng('a.png'), aPng('b.png')]);
      await userEvent.click(screen.getByRole('button', { name: 'Alt text for image 2' }));
      await userEvent.type(screen.getByLabelText('Description'), 'A second fox');
      await userEvent.click(screen.getByRole('button', { name: 'Save' }));

      await userEvent.click(postButton());

      expect(await screen.findByText('Post published')).toBeVisible();
      const [body = ''] = bodies;
      expect(body).toContain('name="content"\r\n\r\nFoxes\r\n');
      expect(body).toContain('name="images"; filename="a.png"');
      expect(body).toContain('name="images"; filename="b.png"');
      expect(body).toContain('name="alt[0]"\r\n\r\n\r\n');
      expect(body).toContain('name="alt[1]"\r\n\r\nA second fox\r\n');
      expect(body.indexOf('filename="a.png"')).toBeLessThan(body.indexOf('filename="b.png"'));
      expect(onPosted).toHaveBeenCalledWith(created);
      expect(attached()).toBeNull();
    });

    test("shows the server's image error inline and keeps the images", async () => {
      server.use(
        http.post('/api/posts', () =>
          apiError(400, 'VALIDATION_ERROR', 'Invalid request', {
            details: [{ field: 'images', message: 'Image 1 could not be read' }],
          }),
        ),
      );
      renderComposer();
      await userEvent.upload(fileInput(), aPng());

      await userEvent.click(postButton());

      expect(await screen.findByRole('alert')).toHaveTextContent('Image 1 could not be read');
      expect(previews()).toHaveLength(1);
    });

    test('is disabled while the email is unverified', () => {
      renderComposer(aCurrentUser({ emailVerified: false }));

      expect(addButton()).toBeDisabled();
    });

    test('attaches images to a reply', async () => {
      const bodies = servePost(aPost({ id: 'new-reply', parentId: 'parent-post' }));
      renderComposer(aCurrentUser(), { id: 'parent-post', username: 'bob' });
      await userEvent.upload(fileInput(), aPng());

      await userEvent.click(screen.getByRole('button', { name: 'Reply' }));

      expect(await screen.findByText('Reply posted')).toBeVisible();
      expect(bodies[0]).toContain('name="parentId"\r\n\r\nparent-post\r\n');
      expect(bodies[0]).toContain('name="images"; filename="a.png"');
    });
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
