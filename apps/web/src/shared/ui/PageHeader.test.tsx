import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { describe, expect, test } from 'vitest';
import { PageHeader } from './PageHeader';

function renderHeader(initialEntries: [string]) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <p>Home page</p> },
      { path: '/list', element: <p>List page</p> },
      { path: '/page', element: <PageHeader title="Followers" subtitle="@bob" /> },
    ],
    { initialEntries },
  );
  render(<RouterProvider router={router} />);
  return router;
}

describe('PageHeader', () => {
  test('shows the title as the page heading, with the subtitle', () => {
    renderHeader(['/page']);

    expect(screen.getByRole('heading', { level: 1, name: 'Followers' })).toBeInTheDocument();
    expect(screen.getByText('@bob')).toBeInTheDocument();
  });

  test('goes back in history when there is an earlier in-app page', async () => {
    const router = renderHeader(['/list']);
    await router.navigate('/page');

    await userEvent.click(await screen.findByRole('button', { name: 'Back' }));

    expect(await screen.findByText('List page')).toBeInTheDocument();
  });

  test('goes home when the page was opened directly', async () => {
    renderHeader(['/page']);

    await userEvent.click(screen.getByRole('button', { name: 'Back' }));

    expect(await screen.findByText('Home page')).toBeInTheDocument();
  });
});
