import type { RouteObject } from 'react-router';
import { AppLayout } from './AppLayout';
import { NotFoundPage } from './NotFoundPage';
import { PlaceholderPage } from './PlaceholderPage';

/**
 * Route table (spec section 11). Each placeholder is replaced by its feature's page in the
 * step that builds it. B2 adds the public-only auth routes; B7 adds `/:username` (and its
 * follow lists), which must stay below the fixed paths.
 */
export const routes: RouteObject[] = [
  {
    element: <AppLayout />,
    children: [
      { index: true, element: <PlaceholderPage title="Home" /> }, // B5: HomePage
      { path: 'search', element: <PlaceholderPage title="Search" /> }, // B8
      { path: 'notifications', element: <PlaceholderPage title="Notifications" /> }, // B10
      { path: 'settings', element: <PlaceholderPage title="Settings" /> }, // B13–B16
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
