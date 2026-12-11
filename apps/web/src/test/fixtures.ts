import type { AuthResponse, CurrentUser, PostDTO, UserSummary } from '@odin/shared';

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

export function aUserSummary(overrides: Partial<UserSummary> = {}): UserSummary {
  return {
    id: '7f1c2a3e-1111-4c1d-9a7b-000000000002',
    username: 'bob',
    displayName: 'Bob Builder',
    avatarUrl: null,
    isPrivate: false,
    ...overrides,
  };
}

/** A live top-level post. Give each post in a list its own `id`. */
export function aPost(overrides: Partial<PostDTO> = {}): PostDTO {
  return {
    id: 'post-1',
    author: aUserSummary(),
    content: 'Hello, Odin!',
    createdAt: new Date().toISOString(),
    editedAt: null,
    deleted: false,
    parentId: null,
    likeCount: 0,
    replyCount: 0,
    likedByMe: false,
    ...overrides,
  };
}
