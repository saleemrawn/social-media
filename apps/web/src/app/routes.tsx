import type { RouteObject } from 'react-router';
import {
  AuthLayout,
  ForgotPasswordPage,
  LoginPage,
  PublicOnlyRoute,
  ReactivatePage,
  RegisterPage,
  RequireAuth,
  ResetPasswordPage,
  VerifyEmailPage,
} from '@/features/auth';
import { HomePage } from '@/features/feed';
import { NotificationsPage } from '@/features/notifications';
import { ThreadPage } from '@/features/posts';
import { FollowListPage, ProfilePage } from '@/features/profile';
import { SearchPage } from '@/features/search';
import { AppLayout } from './AppLayout';
import { NotFoundPage } from './NotFoundPage';
import { PlaceholderPage } from './PlaceholderPage';

/**
 * Route table (spec section 11). Each placeholder is replaced by its feature's page in the
 * step that builds it.
 */
export const routes: RouteObject[] = [
  {
    element: <PublicOnlyRoute />,
    children: [
      {
        element: <AuthLayout />,
        children: [
          { path: 'login', element: <LoginPage /> },
          { path: 'register', element: <RegisterPage /> },
          { path: 'reactivate', element: <ReactivatePage /> },
          { path: 'forgot-password', element: <ForgotPasswordPage /> },
          { path: 'reset-password', element: <ResetPasswordPage /> },
        ],
      },
    ],
  },
  {
    // Signed in or out (spec 5.10): a link opened on another device must still work.
    element: <AuthLayout />,
    children: [{ path: 'verify-email', element: <VerifyEmailPage /> }],
  },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'search', element: <SearchPage /> },
          { path: 'notifications', element: <NotificationsPage /> },
          { path: 'settings', element: <PlaceholderPage title="Settings" /> }, // B13–B16
          { path: 'post/:id', element: <ThreadPage /> },
          // Below the fixed paths, which reserved usernames keep free (spec section 11).
          { path: ':username', element: <ProfilePage /> },
          { path: ':username/followers', element: <FollowListPage kind="followers" /> },
          { path: ':username/following', element: <FollowListPage kind="following" /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
