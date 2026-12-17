import type {
  AuthResponse,
  CurrentUser,
  Me,
  NotificationDTO,
  PostDTO,
  PostImageDTO,
  Profile,
  Relationship,
  UnavailablePost,
  UserReply,
  UserSummary,
} from '@odin/shared';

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

/** `GET /me`: Alice with her bio. */
export function aMe(overrides: Partial<Me> = {}): Me {
  return { ...aCurrentUser(), bio: 'Curious about everything.', ...overrides };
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
    images: [],
    likeCount: 0,
    replyCount: 0,
    likedByMe: false,
    ...overrides,
  };
}

/** One of a post's images, 800×600 with alt text. Give each image in a post its own `url`. */
export function aPostImage(overrides: Partial<PostImageDTO> = {}): PostImageDTO {
  return {
    id: 'image-1',
    url: '/uploads/posts/image-1.webp',
    width: 800,
    height: 600,
    alt: 'A red fox in the snow',
    ...overrides,
  };
}

/** A deleted post that still has replies, as a thread shows it (spec 5.2). */
export function aTombstone(overrides: Partial<PostDTO> = {}): PostDTO {
  return aPost({ id: 'deleted-1', content: '', deleted: true, ...overrides });
}

/** A post the viewer can't see, as a thread shows it (spec 5.1). */
export function anUnavailablePost(overrides: Partial<UnavailablePost> = {}): UnavailablePost {
  return { id: 'unavailable-1', parentId: null, unavailable: true, ...overrides };
}

/** Bob's profile as Alice sees it: public, and neither follows the other. */
export function aProfile(
  overrides: Partial<Omit<Profile, 'relationship'>> & { relationship?: Partial<Relationship> } = {},
): Profile {
  const { relationship, ...rest } = overrides;
  return {
    ...aUserSummary(),
    bio: 'Builds things.',
    createdAt: '2025-03-15T12:00:00.000Z',
    followerCount: 10,
    followingCount: 5,
    postCount: 3,
    ...rest,
    relationship: {
      following: false,
      followedBy: false,
      requested: false,
      blocking: false,
      ...relationship,
    },
  };
}

/** One of a user's replies with the post it answers. Give each reply in a list its own post id. */
export function aUserReply(overrides: Partial<UserReply> = {}): UserReply {
  return {
    post: aPost({ id: 'reply-1', parentId: 'parent-1', content: 'A reply' }),
    parent: aPost({ id: 'parent-1', content: 'The parent post' }),
    ...overrides,
  };
}

/** An unread FOLLOW from Bob. Give each notification in a list its own `id`. */
export function aNotification(overrides: Partial<NotificationDTO> = {}): NotificationDTO {
  return {
    id: 'notification-1',
    type: 'FOLLOW',
    actor: aUserSummary(),
    read: false,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}
