import { render } from '@testing-library/react';
import { StrictMode } from 'react';
import { createMemoryRouter } from 'react-router';
import type { InitialEntry } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import type { CurrentUser } from '@odin/shared';
import { Providers } from '@/app/Providers';
import { routes } from '@/app/routes';
import { anAuthResponse } from './fixtures';
import { mockSignedIn } from './server';

export interface RenderRouteOptions {
  /** Restore this user's session on boot, as a browser with a valid refresh cookie would. */
  signedInAs?: CurrentUser;
  /** Render inside `<StrictMode>`, as `main.tsx` does, so effects run twice on mount. */
  isStrict?: boolean;
}

/**
 * Renders the app's routes at `path` (a URL, or a location with router state) in memory, inside the app's providers, as the browser
 * router would. The session bootstrap is async, so query with `findBy…` first.
 */
export function renderRoute(
  path: InitialEntry,
  { signedInAs, isStrict = false }: RenderRouteOptions = {},
) {
  if (signedInAs) mockSignedIn(anAuthResponse({ user: signedInAs }));
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const app = (
    <Providers>
      <RouterProvider router={router} />
    </Providers>
  );
  return { router, ...render(isStrict ? <StrictMode>{app}</StrictMode> : app) };
}
