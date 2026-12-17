import type { NotificationType } from './notifications.js';

export interface UserSummary {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  isPrivate: boolean;
}

export interface Relationship {
  following: boolean;
  followedBy: boolean;
  requested: boolean;
  blocking: boolean;
}

export interface Profile extends UserSummary {
  bio: string;
  createdAt: string;
  followerCount: number;
  followingCount: number;
  postCount: number;
  relationship: Relationship;
}

export interface CurrentUser extends UserSummary {
  email: string;
  emailVerified: boolean;
  pendingEmail: string | null;
}

/** GET and PATCH /me: the signed-in user with the settings the profile form edits. */
export interface Me extends CurrentUser {
  bio: string;
}

export interface AuthResponse {
  accessToken: string;
  user: CurrentUser;
}

/** One of a post's images (spec section 7), in the post's order. */
export interface PostImageDTO {
  /** Names the image in an edit (`PATCH /posts/:id`). */
  id: string;
  /** The public URL: `/uploads/…` with the local storage driver, else the bucket's. */
  url: string;
  width: number;
  height: number;
  /** The alt text; empty when the author gave none. */
  alt: string;
}

export interface PostDTO {
  id: string;
  author: UserSummary;
  content: string;
  createdAt: string;
  editedAt: string | null;
  deleted: boolean;
  parentId: string | null;
  /** Empty for a tombstone. */
  images: PostImageDTO[];
  likeCount: number;
  replyCount: number;
  likedByMe: boolean;
}

export interface NotificationDTO {
  id: string;
  type: NotificationType;
  actor: UserSummary;
  post?: PostDTO;
  read: boolean;
  createdAt: string;
}

/** A post the viewer may not see, shown in a thread as "This post is unavailable" (spec 5.1). */
export interface UnavailablePost {
  id: string;
  parentId: string | null;
  unavailable: true;
}

/** An entry in a thread: an ancestor of the focused post, or one of its replies. */
export type ThreadPost = PostDTO | UnavailablePost;

/** GET /posts/:id: the focused post and its ancestor chain, root first. */
export interface ThreadResponse {
  post: PostDTO;
  ancestors: ThreadPost[];
}

/** GET /users/:username/replies: one of the user's replies with the post it answers. */
export interface UserReply {
  post: PostDTO;
  parent: ThreadPost;
}

/** GET /users/search: prefix matches, at most `USER_SEARCH_MAX_RESULTS`. */
export interface UserSearchResponse {
  items: UserSummary[];
}
