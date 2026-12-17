import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, test, vi } from 'vitest';
import { POST_MAX_IMAGES, POST_MAX_LENGTH } from '@odin/shared';
import type { PostDTO } from '@odin/shared';
import { Providers } from '@/app/Providers';
import { setSession } from '@/shared/api';
import { anAuthResponse, aPost, aPostImage } from '@/test/fixtures';
import { apiError, server } from '@/test/server';
import { PostEditor } from './PostEditor';

const POST = aPost({ id: 'p1', content: 'Before' });

function renderEditor(post: PostDTO = POST) {
  setSession(anAuthResponse());
  const onSaved = vi.fn<(post: PostDTO) => void>();
  const onCancel = vi.fn<() => void>();
  render(
    <Providers>
      <PostEditor post={post} onSaved={onSaved} onCancel={onCancel} />
    </Providers>,
  );
  return { onSaved, onCancel };
}

const textBox = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Post text' });
const saveButton = () => screen.getByRole('button', { name: 'Save' });

async function replaceText(text: string) {
  await userEvent.clear(textBox());
  await userEvent.click(textBox());
  await userEvent.paste(text);
}

describe('PostEditor', () => {
  test("starts from the post's text, with the caret at its end", () => {
    renderEditor();

    expect(screen.getByRole('form', { name: 'Edit post' })).toBeInTheDocument();
    expect(textBox()).toHaveValue('Before');
    expect(textBox()).toHaveFocus();
    expect(textBox().selectionStart).toBe('Before'.length);
  });

  test('names itself after a reply when the post is one', () => {
    renderEditor(aPost({ parentId: 'p0' }));

    expect(screen.getByRole('form', { name: 'Edit reply' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Reply text' })).toBeInTheDocument();
  });

  test('saves the new text and hands over the saved post', async () => {
    const saved = aPost({ id: 'p1', content: 'After', editedAt: new Date().toISOString() });
    let body: unknown;
    server.use(
      http.patch('/api/posts/p1', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(saved);
      }),
    );
    const { onSaved } = renderEditor();

    await replaceText('After');
    await userEvent.click(saveButton());

    expect(await screen.findByText('Post updated')).toBeVisible();
    expect(body).toEqual({ content: 'After' });
    expect(onSaved).toHaveBeenCalledExactlyOnceWith(saved);
  });

  test('cannot save unchanged text, even with spaces around it', async () => {
    renderEditor();
    expect(saveButton()).toBeDisabled();

    await replaceText('  Before ');
    expect(saveButton()).toBeDisabled();

    await replaceText('Before and after');
    expect(saveButton()).toBeEnabled();
  });

  test('cannot save empty text on a post without images', async () => {
    renderEditor();

    await replaceText('   ');

    expect(saveButton()).toBeDisabled();
  });

  test('can empty the text of a post with images', async () => {
    renderEditor(aPost({ content: 'Before', images: [aPostImage()] }));

    await userEvent.clear(textBox());

    expect(saveButton()).toBeEnabled();
  });

  test('counts the trimmed characters left and refuses text over the limit', async () => {
    renderEditor();
    expect(textBox()).toHaveAccessibleDescription('274 characters left');

    await replaceText(` ${'a'.repeat(POST_MAX_LENGTH)} `);
    expect(textBox()).toHaveAccessibleDescription('0 characters left');
    expect(saveButton()).toBeEnabled();

    await replaceText('a'.repeat(POST_MAX_LENGTH + 2));
    expect(textBox()).toHaveAccessibleDescription('2 characters over');
    expect(saveButton()).toBeDisabled();
  });

  test('shows a server error about the text inline', async () => {
    server.use(
      http.patch('/api/posts/p1', () =>
        apiError(400, 'VALIDATION_ERROR', 'Invalid request', {
          details: [{ field: 'content', message: 'Post cannot be empty' }],
        }),
      ),
    );
    const { onSaved } = renderEditor();

    await replaceText('After');
    await userEvent.click(saveButton());

    expect(await screen.findByText('Post cannot be empty')).toBeInTheDocument();
    expect(textBox()).toBeInvalid();
    expect(textBox()).toHaveAccessibleDescription(/Post cannot be empty/);
    expect(textBox()).toHaveFocus();
    expect(onSaved).not.toHaveBeenCalled();
  });

  test('keeps the text and shows a toast when the save fails otherwise', async () => {
    server.use(
      http.patch('/api/posts/p1', () =>
        apiError(403, 'EMAIL_NOT_VERIFIED', 'Verify your email first'),
      ),
    );
    const { onSaved } = renderEditor();

    await replaceText('After');
    await userEvent.click(saveButton());

    expect(await screen.findByText('Verify your email address for full access')).toBeVisible();
    expect(textBox()).toHaveValue('After');
    expect(saveButton()).toBeEnabled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  test('locks the text and both buttons while saving', async () => {
    let answer = (): void => undefined;
    const answered = new Promise<void>((resolve) => (answer = resolve));
    server.use(
      http.patch('/api/posts/p1', async () => {
        await answered;
        return HttpResponse.json(POST);
      }),
    );
    const { onSaved } = renderEditor();

    await replaceText('After');
    await userEvent.click(saveButton());

    expect(textBox()).toHaveAttribute('readonly');
    expect(saveButton()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();

    answer();
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  test('cancels without saving', async () => {
    const { onSaved, onCancel } = renderEditor();

    await replaceText('After');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onCancel).toHaveBeenCalledOnce();
    expect(onSaved).not.toHaveBeenCalled();
  });

  describe('images', () => {
    const IMAGES = [
      aPostImage({ id: 'i1', url: '/1.webp', alt: 'A red fox' }),
      aPostImage({ id: 'i2', url: '/2.webp', alt: '' }),
    ];
    const PICTURES = aPost({ id: 'p1', content: 'Before', images: IMAGES });
    const aPng = (name = 'new.png') => new File(['png-bytes'], name, { type: 'image/png' });
    const fileInput = () => screen.getByLabelText('Choose images');
    const thumbnails = () =>
      within(screen.getByRole('list', { name: 'Attached images' })).getAllByRole('listitem');

    /** Records the body of each PATCH /posts/p1. */
    function serveEdit() {
      const requests: { contentType: string; body: string }[] = [];
      server.use(
        http.patch('/api/posts/p1', async ({ request }) => {
          requests.push({
            contentType: request.headers.get('Content-Type') ?? '',
            body: await request.text(),
          });
          return HttpResponse.json(PICTURES);
        }),
      );
      return requests;
    }

    async function describeImage(number: number, alt: string) {
      await userEvent.click(screen.getByRole('button', { name: `Alt text for image ${number}` }));
      const dialog = screen.getByRole('dialog', { name: `Describe image ${number}` });
      await userEvent.clear(within(dialog).getByLabelText('Description'));
      await userEvent.type(within(dialog).getByLabelText('Description'), alt);
      await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    }

    test("starts from the post's images, with nothing to save", () => {
      renderEditor(PICTURES);

      expect(thumbnails()).toHaveLength(2);
      expect(screen.getByRole('img', { name: 'A red fox' })).toHaveAttribute('src', '/1.webp');
      expect(saveButton()).toBeDisabled();
    });

    test('removes and describes images as JSON', async () => {
      const requests = serveEdit();
      const { onSaved } = renderEditor(PICTURES);

      await userEvent.click(screen.getByRole('button', { name: 'Remove image 1' }));
      expect(thumbnails()).toHaveLength(1);
      expect(textBox()).toHaveFocus();
      await describeImage(1, 'A blue fox');
      expect(requests).toEqual([]);
      await userEvent.click(saveButton());

      await vi.waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
      expect(JSON.parse(requests[0]?.body ?? '')).toEqual({
        content: 'Before',
        removeImages: ['i1'],
        describeImages: [{ id: 'i2', alt: 'A blue fox' }],
      });
    });

    test('sends everything as multipart when an image is added', async () => {
      const requests = serveEdit();
      const { onSaved } = renderEditor(PICTURES);

      await userEvent.click(screen.getByRole('button', { name: 'Remove image 1' }));
      await describeImage(1, 'A blue fox');
      await userEvent.upload(fileInput(), aPng());
      await describeImage(2, 'A new fox');
      await userEvent.click(saveButton());

      await vi.waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
      const { contentType, body } = requests[0] ?? { contentType: '', body: '' };
      expect(contentType).toContain('multipart/form-data');
      expect(body).toContain('name="content"\r\n\r\nBefore\r\n');
      expect(body).toContain('name="removeImages[0]"\r\n\r\ni1\r\n');
      expect(body).toContain('name="describeImages[0][id]"\r\n\r\ni2\r\n');
      expect(body).toContain('name="describeImages[0][alt]"\r\n\r\nA blue fox\r\n');
      expect(body).toContain('name="alt[0]"\r\n\r\nA new fox\r\n');
      expect(body).toContain('name="images"; filename="new.png"');
    });

    test('undoing a change leaves nothing to save', async () => {
      renderEditor(PICTURES);

      await userEvent.upload(fileInput(), aPng());
      expect(saveButton()).toBeEnabled();
      await userEvent.click(screen.getByRole('button', { name: 'Remove image 3' }));

      expect(saveButton()).toBeDisabled();
    });

    test('cannot save a post left with neither text nor images', async () => {
      renderEditor(aPost({ id: 'p1', content: '', images: IMAGES.slice(0, 1) }));

      await userEvent.click(screen.getByRole('button', { name: 'Remove image 1' }));
      expect(saveButton()).toBeDisabled();

      await userEvent.upload(fileInput(), aPng());
      expect(saveButton()).toBeEnabled();
    });

    test('takes at most four images, the saved ones included', async () => {
      renderEditor(PICTURES);

      await userEvent.upload(fileInput(), [aPng('a.png'), aPng('b.png'), aPng('c.png')]);

      expect(thumbnails()).toHaveLength(POST_MAX_IMAGES);
      expect(screen.getByRole('alert')).toHaveTextContent('You can add up to 4 images');
      expect(screen.getByRole('button', { name: 'Add images' })).toBeDisabled();
    });

    test.each([
      ['images', "This post's images have changed. Reload and try again."],
      ['describeImages[0].alt', 'Description must be at most 1000 characters'],
    ])('shows a server error on %s inline and keeps the draft', async (field, message) => {
      server.use(
        http.patch('/api/posts/p1', () =>
          apiError(400, 'VALIDATION_ERROR', 'Invalid request', { details: [{ field, message }] }),
        ),
      );
      const { onSaved } = renderEditor(PICTURES);

      await userEvent.click(screen.getByRole('button', { name: 'Remove image 1' }));
      await userEvent.click(saveButton());

      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      expect(thumbnails()).toHaveLength(1);
      expect(saveButton()).toBeEnabled();
      expect(onSaved).not.toHaveBeenCalled();
    });

    test('releases only the previews of chosen files', async () => {
      const revoke = vi.spyOn(URL, 'revokeObjectURL');
      renderEditor(PICTURES);

      await userEvent.upload(fileInput(), aPng());
      const preview = within(thumbnails()[2] as HTMLElement).getByRole('presentation');
      const url = preview.getAttribute('src');
      await userEvent.click(screen.getByRole('button', { name: 'Remove image 1' }));
      expect(revoke).not.toHaveBeenCalled();
      await userEvent.click(screen.getByRole('button', { name: 'Remove image 2' }));

      expect(revoke).toHaveBeenCalledExactlyOnceWith(url);
      revoke.mockRestore();
    });
  });
});
