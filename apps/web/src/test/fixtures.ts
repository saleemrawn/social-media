import type { AuthResponse, CurrentUser } from '@odin/shared';

export function aCurrentUser(overrides: Partial<CurrentUser> = {}): CurrentUser {
  return {
    id: '7f1c2a3e-1111-4c1d-9a7b-000000000001',
    username: 'alice',
    displayName: 'Alice Liddell',
    avatarUrl: null,
    isPrivate: false,
    email: 'alice@example.com',
    emailVerified: true,
    pendingEmail: null,
    ...overrides,
  };
}

export function anAuthResponse(overrides: Partial<AuthResponse> = {}): AuthResponse {
  return { accessToken: 'access-token-1', user: aCurrentUser(), ...overrides };
}
