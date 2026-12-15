import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test } from 'vitest';
import type { PostImageDTO } from '@odin/shared';
import { aPostImage } from '@/test/fixtures';
import { PostImages } from './PostImages';

function images(count: number): PostImageDTO[] {
  return Array.from({ length: count }, (_, index) =>
    aPostImage({ url: `/uploads/posts/image-${index + 1}.webp`, alt: `Fox ${index + 1}` }),
  );
}

const grid = () => screen.getByRole('group', { name: /images?$/ });

describe('PostImages', () => {
  test.each([1, 2, 3, 4])('shows %i images in order, each with its alt text', (count) => {
    render(<PostImages images={images(count)} />);

    expect(grid()).toHaveAttribute('data-count', String(count));
    const shown = within(grid()).getAllByRole('img');
    expect(shown.map((image) => image.getAttribute('alt'))).toEqual(
      images(count).map(({ alt }) => alt),
    );
  });

  test('reserves the space of each image and loads it lazily', () => {
    render(<PostImages images={[aPostImage({ width: 640, height: 480 })]} />);

    const image = screen.getByAltText('A red fox in the snow');
    expect(image).toHaveAttribute('src', '/uploads/posts/image-1.webp');
    expect(image).toHaveAttribute('width', '640');
    expect(image).toHaveAttribute('height', '480');
    expect(image).toHaveAttribute('loading', 'lazy');
  });

  test('names the group after its image count', () => {
    render(<PostImages images={images(3)} />);

    expect(grid()).toHaveAccessibleName('3 images');
  });

  test('names each image button, with or without alt text', () => {
    render(<PostImages images={[aPostImage(), aPostImage({ url: '/b.webp', alt: '' })]} />);

    expect(
      screen.getByRole('button', { name: 'View image 1: A red fox in the snow' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'View image 2' })).toBeInTheDocument();
  });

  test('opens an image in a dialog with its alt text, and closes it', async () => {
    render(<PostImages images={images(3)} />);

    await userEvent.click(screen.getByRole('button', { name: 'View image 2: Fox 2' }));

    const dialog = screen.getByRole('dialog', { name: 'Image 2 of 3' });
    expect(within(dialog).getByAltText('Fox 2')).toHaveAttribute(
      'src',
      '/uploads/posts/image-2.webp',
    );
    expect(within(dialog).getByText('Fox 2')).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Close' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'View image 2: Fox 2' })).toHaveFocus();
  });

  test('shows no caption for an image without alt text', async () => {
    render(<PostImages images={[aPostImage({ alt: '' })]} />);

    await userEvent.click(screen.getByRole('button', { name: 'View image 1' }));

    const dialog = screen.getByRole('dialog', { name: 'Image 1 of 1' });
    expect(within(dialog).queryByRole('paragraph')).toBeNull();
  });
});
