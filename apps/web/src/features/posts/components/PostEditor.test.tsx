import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, test, vi } from 'vitest';
import { POST_MAX_LENGTH } from '@odin/shared';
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
});
