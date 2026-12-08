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

export interface AuthResponse {
  accessToken: string;
  user: CurrentUser;
}

export interface PostDTO {
  id: string;
  author: UserSummary;
  content: string;
  createdAt: string;
  editedAt: string | null;
  deleted: boolean;
  parentId: string | null;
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
