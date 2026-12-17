# Odin: Microblog Spec (v1)

_(Working name; rename freely.)_

## 1. Overview

A social media microblogging web app: users post short messages (≤280 chars), follow each other, reply in threads, and like posts. It is a personal/learning project, so the focus is on correctness, clean architecture and good tests, not scale. It is one responsive web app for desktop and mobile browsers.

### Goals

- Core microblog loop: post → follow → chronological feed → reply/like → notify.
- Real-time updates over socket.io.
- Privacy and safety basics: private accounts, blocking, rate limiting.
- Well-tested end to end.

### Non-goals (v1)

Reposts/quotes, bookmarks, @mentions/#hashtags, DMs, post-content search, reporting/admin moderation, OAuth, native apps/PWA/push, algorithmic or explore feeds, Docker.

## 2. Tech stack

| Area                 | Choice                                                                                                                                                                                                                                                                                                                                   |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Language             | TypeScript everywhere (strict mode)                                                                                                                                                                                                                                                                                                      |
| Runtime              | Node.js 22 LTS                                                                                                                                                                                                                                                                                                                           |
| Backend              | Express 5, Prisma ORM, PostgreSQL 16 (local install), socket.io                                                                                                                                                                                                                                                                          |
| Frontend             | React 19 + Vite, React Router, Tailwind CSS, plain `fetch` via a small API client, socket.io-client                                                                                                                                                                                                                                      |
| Icons                | Lucide ([lucide.dev](https://lucide.dev)) via `lucide-react`                                                                                                                                                                                                                                                                             |
| Toasts               | `sonner`                                                                                                                                                                                                                                                                                                                                 |
| Validation           | express-validator on the API. Shared constants and hand-written TS types live in `packages/shared`, and the frontend runs simple form checks built from the same constants.                                                                                                                                                              |
| Auth                 | Passport (`passport`, no sessions): `passport-local` for login and `passport-jwt` for bearer access tokens. bcrypt password hashing (`bcrypt` package, cost factor 12), `jsonwebtoken` to sign access JWTs                                                                                                                               |
| Uploads              | multer (in-memory) + sharp; files on local disk in development, S3-compatible object storage (Supabase Storage) in production (section 9)                                                                                                                                                                                                |
| Email                | nodemailer over SMTP. In dev, [Mailpit](https://mailpit.axllent.org) (a local single binary: SMTP on `:1025`, web inbox on `:8025`).                                                                                                                                                                                                     |
| Rate limiting        | express-rate-limit (in-memory store)                                                                                                                                                                                                                                                                                                     |
| Testing              | Vitest, Supertest, React Testing Library, Playwright                                                                                                                                                                                                                                                                                     |
| Seed data            | [Faker](https://fakerjs.dev) (`@faker-js/faker`, an `apps/api` devDependency) for the seed script and test factories                                                                                                                                                                                                                     |
| Linting & formatting | ESLint 9 with one root config (`eslint.config.js`) covering all workspaces. It uses typescript-eslint (recommended + type-checked rules), with `eslint-plugin-react-hooks` and `eslint-plugin-react-refresh` for `apps/web`. Prettier handles formatting, and `eslint-config-prettier` turns off the ESLint rules that conflict with it. |

## 3. Repository layout (npm workspaces, feature-based)

Both apps are organised **by feature**, not by technical layer. Everything for one feature (routes, validation, logic, UI, tests) lives in one folder. Code used by several features lives in `core/` (API) or `shared/` (web).

```
/
├─ package.json                 # workspaces: apps/*, packages/*; root scripts
├─ eslint.config.js, .prettierrc, .prettierignore
├─ apps/
│  ├─ api/                      # Express + Prisma + socket.io
│  │  ├─ prisma/{schema.prisma, migrations/, seed.ts}
│  │  ├─ uploads/{avatars,posts}/ # gitignored; the local storage driver (section 9)
│  │  ├─ test/                  # test setup only: DB reset, factories (Faker), auth helpers
│  │  └─ src/
│  │     ├─ app.ts              # builds the Express app, mounts each feature's router
│  │     ├─ server.ts           # HTTP server + socket.io bootstrap
│  │     ├─ core/               # cross-cutting, feature-agnostic
│  │     │  ├─ config.ts        # env loading
│  │     │  ├─ db.ts            # Prisma client
│  │     │  ├─ errors.ts        # AppError + error codes
│  │     │  ├─ passport.ts      # Passport setup: JWT strategy, authenticate() bridge to the error envelope
│  │     │  ├─ pagination.ts    # cursor encode/decode helpers
│  │     │  ├─ visibility.ts    # canView(viewer, user) + Prisma where-clauses (rules 5.1)
│  │     │  ├─ userLookup.ts    # :username param + findProfileUser / findContentUser (404 / 403)
│  │     │  ├─ userDto.ts       # UserSummary / CurrentUser mapping
│  │     │  ├─ postDto.ts       # postSelect + PostDTO mapping (shared by posts, feed, notifications…)
│  │     │  ├─ mail/            # nodemailer transport from config, sendMail(), text + HTML templates
│  │     │  ├─ storage/         # object storage: the local and S3 drivers, public URLs (section 9)
│  │     │  ├─ uploads/         # multipart parsing and image reading for uploads (section 9)
│  │     │  ├─ realtime/        # socket.io server, auth handshake, emit helpers
│  │     │  └─ middleware/      # requireAuth, requireVerified, validate, rateLimit, errorHandler
│  │     └─ features/
│  │        ├─ auth/            # register, login, refresh, logout, reactivate, forgot/reset password,
│  │        │                   # email verification (tokens, verify, resend)
│  │        ├─ users/           # profiles, search, /me settings, avatar, deactivate
│  │        ├─ posts/           # create/edit/delete, threads, replies
│  │        ├─ likes/
│  │        ├─ feed/
│  │        ├─ follows/         # follows, follow requests, follower/following lists
│  │        ├─ blocks/
│  │        └─ notifications/   # REST + realtime emits
│  └─ web/                      # Vite React SPA
│     └─ src/
│        ├─ main.tsx
│        ├─ app/                # router, providers, AppLayout (sidebar / bottom tabs)
│        ├─ shared/             # cross-cutting, feature-agnostic
│        │  ├─ api/client.ts    # fetch wrapper, ApiError, refresh-and-retry
│        │  ├─ realtime/        # SocketContext, useSocketEvent, usePostSubscription
│        │  ├─ hooks/           # usePaginatedList, useResource
│        │  ├─ ui/              # Button, Avatar, Modal, Tabs, Spinner, EmptyState…
│        │  └─ utils/
│        └─ features/
│           ├─ auth/            # AuthContext, login/register/reactivate/forgot/reset/verify-email pages,
│           │                   # VerifyEmailBanner
│           ├─ feed/            # HomePage, NewPostsBanner
│           ├─ posts/           # PostCard, Composer, ThreadPage, post actions
│           ├─ profile/         # ProfilePage + tabs, ProfileHeader, follow lists
│           ├─ follows/         # FollowButton, follow-request list
│           ├─ blocks/          # BlockButton, useBlock
│           ├─ search/
│           ├─ notifications/
│           └─ settings/        # profile, account, privacy, deactivate
├─ packages/
│  └─ shared/                   # constants (limits, regexes, enums, reserved usernames),
│                               # request/response TS types, pure form validators
│                               # (grouped by feature: src/posts.ts, src/users.ts…)
└─ e2e/                         # Playwright specs, one file per user flow
```

**Inside an API feature** (e.g. `features/posts/`):

- `posts.routes.ts` is the Express router. Its job is wiring: rate limiters → validators → `validate` → controller.
- `posts.validators.ts` holds the express-validator chains.
- `posts.controller.ts` handles HTTP only: it reads `matchedData`, calls the service and sends the response.
- `posts.service.ts` holds business logic, authorization and Prisma queries, and calls realtime emits.
- `posts.mapper.ts` converts Prisma rows to DTOs (only where it's needed).
- `posts.test.ts` holds the Supertest tests, co-located with the feature.
- `index.ts` is the feature's public API: it exports its router and any service functions other features may call.

**Inside a web feature** (e.g. `features/posts/`):

- `api.ts` holds typed calls built on `shared/api/client`.
- `components/`, `hooks/` and `pages/` hold the feature's UI and logic.
- Tests are co-located as `*.test.tsx`.
- `index.ts` is the public API: the pages for the router and the components other features use (e.g. `PostCard`).
- Imports use the `@/` alias for `src/` and no file extensions (Vite, `moduleResolution: Bundler`). Another feature is imported as `@/features/<name>`; imports inside a feature stay relative.

**Dependency rules** (enforced with ESLint `no-restricted-imports`):

1. Features may import from `core/` or `shared/` and from another feature's `index.ts`, never from its internal files.
2. `core/` and `shared/` never import from `features/`.
3. Avoid circular feature dependencies. Cross-feature side effects go through a service call in one direction. For example, `likes` calls `notifications`; `notifications` never calls `likes`.

Root scripts:

- `dev` runs api + web concurrently (`dev:api` / `dev:web` run one).
- `build`, `test`, `test:e2e`, `db:migrate`, `db:seed`, `typecheck`.
- `lint` runs `eslint .`.
- `format` runs `prettier --write .`.
- `format:check` runs `prettier --check .`.

Root config files: `eslint.config.js`, `.prettierrc`, `.prettierignore` (ignores build output, `uploads/` and Prisma migrations).
In dev, Vite proxies `/api`, `/uploads` and `/socket.io` to the API, so everything is same-origin.

## 4. Data model (Prisma)

All IDs are UUIDs. All timestamps are `DateTime` in UTC.

**User**

- `id`, `username` (unique, stored lowercase, 3–15 chars, `[a-z0-9_]`, not in the reserved list), `email` (unique, lowercase), `passwordHash`
- `emailVerifiedAt?` (null until the current `email` is verified), `pendingEmail?` (lowercase, not unique; a requested new address awaiting verification, see 5.10)
- `displayName` (1–50), `bio` (0–160), `avatarPath?`
- `isPrivate` (default false), `deactivatedAt?`
- `createdAt`, `updatedAt`

**RefreshToken**: `id`, `userId`, `tokenHash` (SHA-256), `familyId`, `expiresAt`, `revokedAt?`, `replacedById?`, `createdAt`

**PasswordResetToken**: `id`, `userId`, `tokenHash` (SHA-256, unique), `expiresAt`, `usedAt?`, `createdAt`; index `(userId)`

**EmailVerificationToken**: `id`, `userId`, `email` (the address this token verifies), `tokenHash` (SHA-256, unique), `expiresAt`, `usedAt?`, `createdAt`; index `(userId)`

**Post**

- `id`, `authorId`, `content` (0–280 chars after trim, measured in Unicode code points; at least 1 unless the post has images)
- `parentId?` (direct parent if this is a reply), `rootId?` (top of the thread)
- `createdAt`, `editedAt?`, `deletedAt?`
- Indexes: `(authorId, createdAt desc)`, `(parentId, createdAt)`

**PostImage**: `id`, `postId`, `key` (the storage key, section 9), `width`, `height` (pixels, after processing), `alt` (0–1000 code points after trim, default `""`), `position` (0–3, the order in the post), `createdAt`; unique `(postId, position)`; deleted with its post (cascade)

**Like**: `userId`, `postId`, `createdAt`; PK `(userId, postId)`

**Follow**: `followerId`, `followingId`, `createdAt`; PK `(followerId, followingId)`

**FollowRequest**: `requesterId`, `targetId`, `createdAt`; PK `(requesterId, targetId)`

**Block**: `blockerId`, `blockedId`, `createdAt`; PK `(blockerId, blockedId)`

**Notification**

- `id`, `recipientId`, `actorId`, `type` enum: `LIKE | REPLY | FOLLOW | FOLLOW_REQUEST | FOLLOW_ACCEPTED`
- `postId?`, `readAt?`, `createdAt`
- Index `(recipientId, createdAt desc)`

Counts (likes, replies, followers, following) are computed with Prisma `_count`. No denormalised counters in v1.

### Seed data

`prisma/seed.ts` builds the dev and E2E dataset with [Faker](https://fakerjs.dev) (`@faker-js/faker`).

- **Reproducible:** it calls `faker.seed(SEED)` with a fixed number, so every run produces the same dataset. It resets the tables first, so it can be re-run.
- **Volumes** are named constants at the top of the file: for example, about 50 users with 0–7 top-level posts each, plus replies, likes and follows.
- **Users:**
  - usernames come from `faker.internet.username()`, normalised to the username rules (lowercase, `[a-z0-9_]`, 3–15 chars, not reserved) and de-duplicated;
  - emails come from `faker.internet.email()` (lowercased and unique), display names from `faker.person.fullName()`, and bios from `faker.person.bio()` (truncated to 160 chars);
  - every seeded user is verified (5.10) and shares one password, hashed once and reused: `SEED_PASSWORD` (section 13), else the documented dev password `Odin-dev-2026!`. The seed refuses a password that fails the rules of section 12. The E2E setup always passes its own;
  - about 10% of users are private and a few are deactivated;
  - avatars come from the photos in `prisma/seed/avatars/`, one per seeded user, matched by display name (lowercased, spaces as `_`, `.png`: `Dr. Arthur Sauer` → `dr._arthur_sauer.png`). Each is processed like an upload (section 9) and stored through the storage driver under the key `avatars/{userId}-seed.webp`, a fixed name that a re-run overwrites. A user without a photo keeps the initials fallback, and the seed lists them.
- **Posts:**
  - content comes from a hand-written bank of posts and replies about technology in `prisma/seed/content/`, one file per topic. Each top-level post is used once, and a reply comes from the topic of its thread, so threads stay on topic; once the bank runs out, no more are made. The seed refuses any entry that fails `validatePostContent` or appears twice;
  - replies form threads 1–3 levels deep, with `parentId` and `rootId` set correctly;
  - a few posts are edited, and a few are soft-deleted tombstones that have replies;
  - `createdAt` is spread over the past 90 days (`faker.date.recent`), so the feed and pagination have depth.
- **Relations:**
  - follows, pending follow requests (only to private accounts), likes and a few blocks;
  - there are no follows, likes or replies between blocked pairs;
  - notifications are generated to match those actions and follow the 5.7 rules: none for self-actions, none between blocked users, and some are marked read.
- **Fixed accounts:** besides the random users, the seed always creates `alice`, `bob` and `carol` (public, verified, using the dev password). The E2E flows in section 14 use them as users A, B and C.

## 5. Core rules

### 5.1 Visibility

A viewer **can see** user U's content when all of these hold:

1. U is not deactivated.
2. Neither has blocked the other.
3. U is public, **or** the viewer is U, **or** the viewer follows U.

Unauthenticated visitors are redirected to login. The whole app requires an account.

For posts that aren't visible:

- Direct fetch → `404`.
- Inside a thread (as an ancestor or a reply) → a placeholder "This post is unavailable".

Private profile seen by a non-follower: the header is visible (avatar, display name, username, bio, counts, "Request to follow" button). Posts, Replies, Likes and follower/following lists are hidden: those endpoints return `403 FORBIDDEN` (the account exists, so it isn't a 404).

A private account still appears wherever a user is listed or counted: search, follower/following lists and counts, follow requests, notification actors and `likeCount`. Only its content (posts, replies, likes) is gated.

### 5.2 Posts and threads

- Create a top-level post or a reply (`parentId`). A reply needs the parent to be visible to the author, and the parent must not be deleted. A missing, invisible or deleted parent gives `404`.
- **Images:** a post or reply can carry up to 4 images, each with optional alt text, attached when it is created or edited (section 9). A post with images may have empty text; one without needs at least one character. Images keep the order they were sent in, and those added by an edit go at the end.
- Edit any time, by the author only. The content is replaced, `editedAt` is set, and the UI shows "edited · {time}". No history is kept. The same edit can remove images, change their alt text and add new ones, up to 4 in total; images it doesn't name stay as they are. The text may be emptied only if the edited post has images.
- Delete is a soft delete (`deletedAt`). A deleted post that has replies shows as a tombstone "This post was deleted", and its replies stay visible. A deleted post with no replies disappears entirely (a direct fetch gives `404`). Likes on deleted posts are removed, and so are its images (rows and stored objects).
  - A tombstone is a PostDTO with `deleted: true`, empty `content` and no `images`. Tombstones only appear in thread views, never in the feed.
  - A deleted post can't be edited or deleted again (`404`).
- Thread view (`/post/:id`): the ancestor chain is shown above, the focused post in the middle, and direct replies below, oldest first and paginated. Click a reply to focus it.

### 5.3 Feed

Home feed: the viewer's own top-level posts plus top-level posts from the users they follow, newest first, cursor-paginated. Replies and deleted posts are not shown in the feed. Posts by blocked or deactivated users are excluded.

### 5.4 Follows and private accounts

- Following a public account creates a `Follow` immediately and sends a `FOLLOW` notification.
- Following a private account creates a `FollowRequest` and sends a `FOLLOW_REQUEST` notification. The target can accept (this creates the Follow, changes the target's `FOLLOW_REQUEST` notification into a `FOLLOW` in place, keeping its time and read state, and sends `FOLLOW_ACCEPTED` to the requester) or reject (silent: the request and its notification are removed). The requester can cancel.
- Unfollow, or cancel a pending request, at any time.
- When an account switches from private to public, all pending requests are auto-accepted in the same transaction, exactly as if each were accepted by hand.

### 5.5 Blocking

Blocking:

- Removes follows in both directions and any pending requests between the two users, with their `FOLLOW` and `FOLLOW_REQUEST` notifications, as if each had unfollowed the other.
- Prevents either user from following, replying to, liking or viewing the other.
- Hides each user from the other in search, user lists and counts, feed, threads (placeholder), like lists, `likeCount` and notifications.

Profiles of a blocked pair (A blocks B):

- A still opens B's profile header, with `relationship.blocking: true`, so the page offers Unblock. B's content tabs give A `403 FORBIDDEN`, and following B gives `403` until A unblocks.
- B gets `404` for A's profile, its tabs, and block, unblock and follow, exactly as for an unknown or deactivated account. B's profile page shows "This account is unavailable".
- Because block and unblock look the target up the same way, B can't block A while A's block stands. A `204` would reveal that A is active.

Blocking is silent: the blocked user is not notified. Unblocking does not restore follows. Likes and other notifications between the two are kept, only hidden, so they reappear after an unblock.

### 5.6 Likes

A user can like any post visible to them, once per post. They can unlike. The post author gets a `LIKE` notification, except for self-likes.

### 5.7 Notifications

- Created for: like, reply (to the parent's author), follow, follow request, follow accepted.
- Never created for self-actions or between blocked users.
- Removed when the source action is undone: unlike, unfollow, a cancelled or rejected request, a deleted reply. An accepted request (by hand or on going public) turns its `FOLLOW_REQUEST` into a `FOLLOW` in place. A leftover request settled by a direct follow swaps its `FOLLOW_REQUEST` for a new `FOLLOW`.
- Repeating an idempotent action (follow, like) never creates a second notification.
- The list and the unread count hide notifications whose actor is no longer visible (deactivated, or blocked either way) or whose post the viewer can no longer see. A private requester stays listed.
- A list view, newest first, with an unread badge. Opening the list marks the notifications it shows read, so the badge clears; rows that were unread on arrival stay highlighted for the visit. The API can also mark everything read (`POST /notifications/read` without `ids`).

### 5.8 Account settings and lifecycle

- **Profile:** display name, bio, avatar (upload/remove), private toggle.
- **Current password:** username, email and password changes and deactivation all ask for it. A wrong one gives `400 VALIDATION_ERROR` on the `currentPassword` field, never a `401`, which the client would take for an expired session.
- **Username change:** requires the current password; the new name follows the registration rules and must be unique (a deactivated account's name stays taken), else `409 CONFLICT` on `username`. The old name is freed immediately. Sending the current name changes nothing.
- **Email change:** requires the current password. The new address takes effect only once it is verified (5.10).
- **Password change:** requires the current password; the new one follows the normal password rules (section 12) and must differ from the current one. The refresh cookie never reaches `/me`, so the API can't single out the caller's own session: it revokes every refresh token and starts a new session for the caller, returned like a login. Once it commits, the user's open sockets are disconnected (section 8), the caller's included; the client reconnects with the new access token. It also invalidates any outstanding reset tokens (5.9).
- **Blocked users:** a list with unblock buttons.
- **Deactivate (soft delete):** requires the current password. It sets `deactivatedAt`, revokes all refresh tokens and returns `204`. Once it commits, the user's open sockets are disconnected (section 8), and their access token gets `401` from then on. The user and all their content disappear (as in 5.1) and their username stays reserved. Nothing is ever purged. The refresh cookie can't be cleared from `/me` (its path is `/api/auth`), but it no longer works, so the client's next refresh gets a `401` and clears it.
- **Reactivation:** a deactivated account can only be restored through the reactivation form or a password reset (5.9), never through a normal login.
  - Logging in to a deactivated account with correct credentials does not sign the user in. It returns `403` with code `ACCOUNT_DEACTIVATED`, and the client redirects to `/reactivate`. With wrong credentials, the usual `401` is returned, so the response doesn't reveal whether the account is deactivated.
  - The `/reactivate` page asks for the **email address**, the **current password**, and a **new password** with a confirmation field. If the user logged in with their email, it is prefilled.
  - Rules for the new password: the normal password rules (section 12), it must differ from the current password, and both entries must match (the match is checked on the client only).
  - Submitting calls `POST /auth/reactivate`. In one transaction, the API:
    1. verifies that the email and current password belong to a deactivated account;
    2. sets the new password hash;
    3. clears `deactivatedAt`;
    4. revokes any leftover refresh tokens and outstanding reset tokens;
    5. issues tokens as a normal login does.
  - Errors:
    - Wrong email or password → `401`, with the same generic message as login. The email is only checked for presence, so a malformed one also gets this `401`. The password is checked even for an unknown email, so response time doesn't reveal which accounts exist.
    - The account isn't deactivated → `401` with that same message, so the response can't be used to check which accounts are deactivated. A reactivation that loses a race with another one (or with a password reset) gets this `401` too.
    - The new password fails validation → `400 VALIDATION_ERROR`.
  - The page has a "Back to login" link to cancel.

### 5.9 Password reset

A user who has forgotten their password gets a single-use reset link by email.

1. **Request.**
   - The login page has a "Forgot password?" link to `/forgot-password`. The form asks for **email** and **username**.
   - `POST /auth/forgot-password { email, username }` always returns `200 { message: "If an account matches, we've emailed a reset link." }`. This applies whether or not anything matches, so the endpoint can't be used to discover accounts. The page then replaces the form with that message.
   - The email is sent without awaiting it, so response time doesn't reveal a match either.
   - Both fields are only checked for presence (`400 VALIDATION_ERROR` if missing or empty), as in reactivation: a malformed value simply matches nothing.
2. **On a match** (both values belong to the same account, compared case-insensitively; deactivated accounts included):
   - The match uses the account's current `email`, verified or not, so a user who never verified isn't locked out. A `pendingEmail` (5.10) never matches and never receives reset links.
   - delete that user's previous tokens (unused ones, and the expired or used ones of item 8);
   - create 256 random bits (base64url) and store only the SHA-256 hash, with a 30-minute expiry;
   - email the link `${APP_URL}/reset-password?token=…`.
3. **Email content:**
   - plain-text and simple HTML versions;
   - the username, the link and the expiry time;
   - a line saying "If you didn't request this, ignore this email — your password hasn't changed."
4. **Reset page:**
   - `/reset-password` reads the token and then removes it from the address bar (a `replace` navigation, which is `history.replaceState` under the browser router). The page keeps the token in state.
   - Without a token, or after `400 INVALID_RESET_TOKEN`, the page says the link is invalid or has expired and links to `/forgot-password` for a new one.
   - It shows **new password** and **confirm password** fields. The match is checked on the client; the normal password rules apply (section 12).
   - The page is served with `Referrer-Policy: no-referrer` (the helmet default), so the token doesn't leak to other sites. `index.html` also sets `<meta name="referrer" content="no-referrer">`, which covers the dev server too.
5. **`POST /auth/reset-password { token, newPassword }`:** `newPassword` follows the normal password rules only; it needn't differ from the current one, which the user has forgotten. The API:
   1. looks up the token by hash;
   2. rejects it if it's missing, used or expired → `400 INVALID_RESET_TOKEN`. This runs before the new password is hashed, so a bad link costs no bcrypt work.

   Then, in one transaction, it:

   3. claims the token: marks it as used only if it is still unused and unexpired (a concurrent reset with the same token gets the same `400`), and deletes the user's other reset tokens;
   4. sets the new bcrypt hash;
   5. revokes **all** refresh tokens (sign out everywhere);
   6. if the account is deactivated, clears `deactivatedAt` (a reset reactivates it);
   7. if `emailVerifiedAt` is null, sets it: using the link proves control of that inbox.

   Once it commits, it disconnects the user's open sockets (section 8), sends a "Your Odin password was changed" email and returns `204`. The client redirects to `/login` with a success toast; the user is not signed in automatically.

6. **Unchanged until used:** the current password keeps working until a reset link is actually used, so requesting a reset can't lock anyone out.
7. **Other invalidation:** a password change in settings or through reactivation also deletes any outstanding reset tokens.
8. **Cleanup:** expired or used tokens are pruned on each new request for that user. No background job is needed in v1.

### 5.10 Email verification

A user proves they control their email address by clicking a single-use link. Unverified users can sign in and browse, but can't post or interact until they verify.

1. **On register:**
   - `emailVerifiedAt` stays null.
   - The API creates a verification token: 256 random bits (base64url), with only the SHA-256 hash stored, bound to `email`, with a 24-hour expiry.
   - It emails the link `${APP_URL}/verify-email?token=…`. The email is sent without awaiting it, as in 5.9.
2. **Soft gate:**
   - The `requireVerified` middleware runs after `requireAuth` and before the route's validators, so an unverified user gets `403 EMAIL_NOT_VERIFIED` (when `emailVerifiedAt` is null) even for an invalid body.
   - It guards `POST /posts` (posts and replies), `PATCH /posts/:id`, `POST /posts/:id/like` and `POST /users/:username/follow`.
   - Everything else stays allowed: reading, settings, avatar, block/unblock, unlike/unfollow, notifications and the socket connection.
3. **Verify page:**
   - `/verify-email` reads the token and then removes it from the address bar (`history.replaceState`).
   - It works whether or not the user is signed in, so a link opened on another device still works. It sits outside both route guards and always uses the signed-out layout.
   - It waits for the session to be restored, then calls `POST /auth/verify-email { token }` once (the token is single-use, so StrictMode's second effect run must not send it again). On success it shows an "Email verified" toast. A signed-in user gets the current user refetched (`GET /me`) and is sent to `/`; anyone else is sent to `/login`.
   - Without a token, or after `400 INVALID_VERIFICATION_TOKEN`, it explains that the link is invalid or expired. After a `409` it shows the API's message. Any other failure (network, rate limit) offers "Try again" with the same token.
   - On failure it also offers a resend button, if the user is signed in and has something to verify (an unverified email or a pending one).
4. **`POST /auth/verify-email { token }`** needs no auth and runs in one transaction:
   1. look up the token by hash;
   2. reject it if it's missing, used or expired → `400 INVALID_VERIFICATION_TOKEN`;
   3. reject it with the same error if `token.email` is neither the user's `email` nor their `pendingEmail` (it was superseded);
   4. if the token is for `pendingEmail`:
      - if another account now uses that address → `409 CONFLICT`. Nothing changes and the token stays unused;
      - otherwise set `email = pendingEmail`, clear `pendingEmail`, and delete any outstanding reset tokens;
   5. set `emailVerifiedAt` to now;
   6. mark the token as used and delete the user's other verification tokens.

   It returns `204`.

5. **Resend:**
   - `POST /me/email/verification` (auth) deletes the user's unused verification tokens and sends a new link.
   - The link goes to `pendingEmail` if one is set, otherwise to `email` if it is unverified.
   - If there is nothing to verify it returns `409 CONFLICT`; otherwise `204`.
6. **Email change** (`PATCH /me/email { email, currentPassword }`):
   - It requires the current password. The new address is normalised and follows the registration rules.
   - If another account's `email` (deactivated accounts included) is the address → `409 CONFLICT` on `email`. Another account's `pendingEmail` doesn't block it: whichever account verifies first gets the address.
   - It needs no verification (it isn't behind `requireVerified`), so an unverified user can fix a typo.
   - **If the current email is unverified** (e.g. a typo at sign-up):
     - `email` is replaced directly, old verification tokens and outstanding reset tokens are deleted, and a new link is sent to the new address;
     - the old address was never proven, so nothing is lost and no notice is sent.
   - **If the current email is verified:**
     - the new address is stored as `pendingEmail` and a verification link is sent to it, replacing any earlier link;
     - the old address gets a notice: "A change of your Odin email to {new} was requested. If this wasn't you, change your password.";
     - `email` stays in use for login and password reset until the new address is verified;
     - submitting the pending address again sends a fresh link and a fresh notice.
   - Submitting the current address again clears `pendingEmail` and deletes its tokens. Nothing is mailed, and an unverified user's link to their current address keeps working.
   - The response is `200 { email, pendingEmail, emailVerified }`.
   - `DELETE /me/email/pending` cancels a pending change and deletes its tokens (`204`, also when nothing is pending).
7. **Email content:**
   - plain-text and simple HTML versions;
   - the username, the link and the expiry time;
   - a line saying "If you didn't create an Odin account or request this change, ignore this email."
8. **Cleanup:** expired or used tokens are pruned on each new token request for that user. No background job is needed.
9. **Seed data:** seeded users are created already verified.

## 6. Authentication

- **Access token:** a JWT signed HS256 with `JWT_ACCESS_SECRET`, 15 min expiry, payload `{ sub: userId }`. It is returned in JSON bodies, held in memory only on the client, and sent as `Authorization: Bearer`.
- **Refresh token:** 256 random bits, base64url. Only its SHA-256 hash is stored. Cookie settings: `refresh_token`, `HttpOnly`, `Secure` (in prod), `SameSite=Strict`, `Path=/api/auth`, 30-day expiry.
- **Rotation:** every `/auth/refresh` call revokes the presented token and issues a new one in the same family. If a revoked token is presented again, the whole family is revoked (reuse detection).
- **App boot:** the SPA calls `/auth/refresh` to restore the session. A 401 response means the user is logged out.
- **API client:** on a `401` from any call, it does one single-flight refresh, retries the call once, and otherwise logs the user out.
- **Logout:** revokes the current refresh token and clears the cookie.
- **Passport:** all strategies run with `session: false`. A strategy failure becomes the usual `401` error envelope (never Passport's plain-text `401` or a `WWW-Authenticate` challenge).
  - `POST /auth/login` checks credentials with `passport-local` (`identifier` + `password`), after the express-validator chain.
  - Register, refresh rotation and logout are custom; Passport has no stateless refresh flow.
  - The socket.io handshake can't run Passport middleware, so it verifies the access token with the same secret, algorithm and `sub` rules from `core/accessToken.ts`.
- **Middleware:**
  - `requireAuth` is the `passport-jwt` strategy: it verifies the JWT and loads the user, including `emailVerifiedAt`.
  - Deactivated users get `401`.
  - `requireVerified` runs after `requireAuth` on the gated routes and returns `403 EMAIL_NOT_VERIFIED` for unverified users (5.10).
  - An `optionalViewer` variant is not needed, because every route requires auth except `/auth/*` and static uploads.

## 7. REST API

Base path is `/api`. JSON in and out.

**Validation:**

- Each route declares an express-validator chain in its feature's `<feature>.validators.ts` (e.g. `features/posts/posts.validators.ts`), such as `body('content').trim().isLength({ min: 1, max: POST_MAX_LENGTH })`.
- The chains are built from the constants in `packages/shared`.
- A shared `validate` middleware runs `validationResult(req)`. On failure it responds `400 VALIDATION_ERROR` with `details: [{ field, message }]`.
- Handlers read only `matchedData(req)`, so unknown fields are dropped.

**Errors** use the shape `{ error: { code: string, message: string, details?: unknown } }`. Codes include `VALIDATION_ERROR` (400), `UNAUTHORIZED` (401), `FORBIDDEN` (403), `ACCOUNT_DEACTIVATED` (403), `EMAIL_NOT_VERIFIED` (403), `INVALID_RESET_TOKEN` (400), `INVALID_VERIFICATION_TOKEN` (400), `NOT_FOUND` (404), `CONFLICT` (409), `RATE_LIMITED` (429).

**Pagination:** list endpoints take `?cursor=&limit=` (default 20, max 50) and return `{ items, nextCursor | null }`. The cursor is an opaque base64 of `(createdAt, id)`.

**PostDTO**: `{ id, author: UserSummary, content, createdAt, editedAt, deleted: boolean, parentId, images: PostImageDTO[], likeCount, replyCount, likedByMe }`.

**PostImageDTO**: `{ id, url, width, height, alt }`, in the post's order. An edit names an image by its `id`. `url` is the image's public URL (section 9); `width` and `height` let the client reserve its space before it loads.

- `likeCount` counts likes from users whose profile the viewer can see (private accounts included). `replyCount` counts replies that aren't deleted and whose author's content the viewer can see.
- A tombstone has `deleted: true`, `content: ""` and `images: []`.

**LikeResponse**: `{ likeCount, likedByMe }`, the post's like state after a like or unlike, counted the same way as in PostDTO.

**UnavailablePost**: `{ id, parentId, unavailable: true }`. It stands in for a post the viewer can't see inside a thread (5.1), without revealing its author or content. **ThreadPost** is `PostDTO | UnavailablePost`.

**UserSummary**: `{ id, username, displayName, avatarUrl, isPrivate }`.

**Profile**: `UserSummary + { bio, createdAt, followerCount, followingCount, postCount, relationship: { following, followedBy, requested, blocking } }`.

- `followerCount` and `followingCount` count users whose profile the viewer can see (private accounts included). `postCount` counts the user's live posts, replies included.
- `relationship` is from the viewer's side: `following` (the viewer follows them), `followedBy` (they follow the viewer), `requested` (the viewer has a pending request to them), `blocking` (the viewer blocks them).

**UserReply**: `{ post: PostDTO, parent: ThreadPost }`, one of the user's replies with the post it answers. A deleted parent is a tombstone and a hidden one an UnavailablePost, as in a thread.

**CurrentUser** (the `user` returned by register, login, reactivate and refresh, and by `GET /me`): `UserSummary + { email, emailVerified: boolean, pendingEmail: string | null }`.

**Me** (`GET` and `PATCH /me`): `CurrentUser + { bio }`, the signed-in user with the settings the profile form edits.

Routes marked _(verified only)_ also run `requireVerified` (5.10).

The profile content tabs (`/users/:username/posts`, `/replies`, `/likes`, `/followers`, `/following`) return `404` for an unknown or deactivated user or one who blocks the viewer, and `403 FORBIDDEN` for a private account the viewer doesn't follow or a user the viewer blocks (5.1, 5.5).

| Method & path                             | Purpose                                                                                                                                                                                                       |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Auth**                                  |                                                                                                                                                                                                               |
| POST `/auth/register`                     | `{ username, email, password, displayName }` → `{ accessToken, user }` + refresh cookie                                                                                                                       |
| POST `/auth/login`                        | `{ identifier (email or username), password }` → `{ accessToken, user }` + refresh cookie; `403 ACCOUNT_DEACTIVATED` for a deactivated account                                                                |
| POST `/auth/reactivate`                   | `{ email, currentPassword, newPassword }` → `{ accessToken, user }` + refresh cookie (see 5.8)                                                                                                                |
| POST `/auth/refresh`                      | cookie → `{ accessToken, user }` + rotated cookie                                                                                                                                                             |
| POST `/auth/logout`                       | revoke + clear cookie                                                                                                                                                                                         |
| POST `/auth/forgot-password`              | `{ email, username }` → always `200` with a generic message (see 5.9)                                                                                                                                         |
| POST `/auth/reset-password`               | `{ token, newPassword }` → `204`; `400 INVALID_RESET_TOKEN` if the token is missing, used or expired                                                                                                          |
| POST `/auth/verify-email`                 | `{ token }` → `204`; `400 INVALID_VERIFICATION_TOKEN` if missing, used, expired or superseded; `409` if a pending address was taken meanwhile (see 5.10)                                                      |
| **Me / settings**                         |                                                                                                                                                                                                               |
| GET `/me`                                 | Me                                                                                                                                                                                                            |
| PATCH `/me`                               | `{ displayName?, bio?, isPrivate? }` → Me; strings are trimmed, `isPrivate` must be a boolean, `400` if none is sent                                                                                          |
| PUT `/me/avatar`                          | multipart `avatar` → CurrentUser; `400 VALIDATION_ERROR` for a missing file, a bad type, a file over 2 MB or an unreadable image (see section 9)                                                              |
| DELETE `/me/avatar`                       | remove avatar → `204`                                                                                                                                                                                         |
| PATCH `/me/username`                      | `{ username, currentPassword }` → CurrentUser; `409` if the name is taken (see 5.8)                                                                                                                           |
| PATCH `/me/email`                         | `{ email, currentPassword }` → `{ email, pendingEmail, emailVerified }`; a verified account gets a pending address (see 5.10)                                                                                 |
| POST `/me/email/verification`             | resend the verification link → `204`; `409` if there is nothing to verify                                                                                                                                     |
| DELETE `/me/email/pending`                | cancel a pending email change → `204`                                                                                                                                                                         |
| PATCH `/me/password`                      | `{ newPassword, currentPassword }` → `{ accessToken, user }` + new refresh cookie; every earlier refresh token is revoked (see 5.8)                                                                           |
| POST `/me/deactivate`                     | `{ currentPassword }` → `204`; revokes every refresh token and disconnects the user's sockets (see 5.8)                                                                                                       |
| GET `/me/follow-requests`                 | incoming pending requests as `UserSummary`, newest first (paginated); deactivated requesters are left out                                                                                                     |
| POST `/me/follow-requests/:userId/accept` | accept → `204`; `404` without a pending request from that (active) user; `400` for a non-UUID id                                                                                                              |
| DELETE `/me/follow-requests/:userId`      | reject → `204`, idempotent; `400` for a non-UUID id                                                                                                                                                           |
| GET `/me/blocks`                          | users the viewer blocks as `UserSummary`, newest block first (paginated); deactivated users are left out                                                                                                      |
| **Users**                                 |                                                                                                                                                                                                               |
| GET `/users/search?q=`                    | prefix match on username and display name, case-insensitive, max 20, ordered by username → `{ items: UserSummary[] }`; `q` is 1–50 characters                                                                 |
| GET `/users/:username`                    | Profile                                                                                                                                                                                                       |
| GET `/users/:username/posts`              | live top-level posts, newest first                                                                                                                                                                            |
| GET `/users/:username/replies`            | live replies, newest first, as `UserReply` (with parent context)                                                                                                                                              |
| GET `/users/:username/likes`              | live posts the user liked, by authors the viewer can see, as PostDTO; newest like first                                                                                                                       |
| GET `/users/:username/followers`          | UserSummary list, newest follow first                                                                                                                                                                         |
| GET `/users/:username/following`          | UserSummary list, newest follow first                                                                                                                                                                         |
| POST `/users/:username/follow`            | follow or request → `{ state: "following" \| "requested" }`, idempotent; `403` for yourself _(verified only)_                                                                                                 |
| DELETE `/users/:username/follow`          | unfollow or cancel request                                                                                                                                                                                    |
| POST `/users/:username/block`             | block → `204`, idempotent, silent; removes follows and requests both ways; `403` for yourself; `404` if the user blocks the viewer                                                                            |
| DELETE `/users/:username/block`           | unblock → `204`, idempotent; follows are not restored                                                                                                                                                         |
| **Posts**                                 |                                                                                                                                                                                                               |
| GET `/feed`                               | home feed                                                                                                                                                                                                     |
| POST `/posts`                             | `{ content, parentId? }` as JSON, or as multipart with up to 4 `images` files and `alt[0]`…`alt[3]` → PostDTO; `400 VALIDATION_ERROR` on `images` or `alt` for a bad upload (see section 9) _(verified only)_ |
| GET `/posts/:id`                          | `{ post: PostDTO, ancestors: ThreadPost[] }`, ancestors root first                                                                                                                                            |
| GET `/posts/:id/replies`                  | direct replies (`ThreadPost`), oldest first                                                                                                                                                                   |
| PATCH `/posts/:id`                        | `{ content, removeImages?, describeImages? }` as JSON, or as multipart with new `images` and `alt[i]` (author only); `400 VALIDATION_ERROR` on `images` for bad ones (see section 9) _(verified only)_        |
| DELETE `/posts/:id`                       | soft delete (author only)                                                                                                                                                                                     |
| POST `/posts/:id/like`                    | like (idempotent) → LikeResponse; `404` unless the post is live and visible _(verified only)_                                                                                                                 |
| DELETE `/posts/:id/like`                  | unlike (idempotent) → LikeResponse; `404` unless the post is live and visible                                                                                                                                 |
| **Notifications**                         |                                                                                                                                                                                                               |
| GET `/notifications`                      | newest first: `{ id, type, actor: UserSummary, post?: PostDTO, read, createdAt }`; `post` is set for `LIKE` (the liked post) and `REPLY` (the reply)                                                          |
| GET `/notifications/unread-count`         | `{ count }` of unread notifications, counted over the same set the list shows                                                                                                                                 |
| POST `/notifications/read`                | `{ ids? }` (1–100 UUIDs) → `204`; omitting `ids` marks all read. Ids that aren't the viewer's are ignored, and a read time is never overwritten                                                               |

Static files, with the local storage driver only (section 9): `GET /uploads/avatars/:file` and `GET /uploads/posts/:file`.

## 8. Real-time (socket.io)

- **Connection:** the server shares the HTTP server with Express. The handshake carries `auth: { token: accessToken }`, which is verified on connect. Each socket joins room `user:{id}`.
  - On access-token refresh, the client reconnects with the new token. It connects over WebSocket only (no long-polling), same-origin through the dev proxy.
  - The client refetches the unread count on every connect, reconnects included, since pushes sent while it was disconnected are lost.
  - The handshake is the only auth check, so the actions that sign a user out everywhere also close their open sockets: deactivation and password change (5.8), and password reset (5.9). The client gets `io server disconnect`, which socket.io doesn't retry, and refreshes the session at once. After a password change that refresh succeeds and the client reconnects with the new access token. After any other sign-out everywhere it fails with `401`, which signs the tab out and sends it to login. Any other failure reconnects with the current token. The caller's own password change must hold the `odin:refresh` lock (section 11) until its response has set the new cookie, so the tab never refreshes with the revoked one.
  - A message larger than 16 KB closes the connection (`maxHttpBufferSize`; the largest real payload, a 100-id subscribe, is about 4 KB).
  - A missing, invalid or expired token, or a deactivated user, makes the connection fail: the client's `connect_error` has `message: "UNAUTHORIZED"` and `data: { code: "UNAUTHORIZED", message }`. The client then refreshes and retries with the new token. If that token is refused too, the client gives up until the token changes again. A server fault during the handshake fails the same way with `INTERNAL_ERROR`, and the client retries it after 5 seconds without refreshing. A transient failure (no response, a dropped connection) is left to socket.io's own reconnection.
  - Unverified users can connect (5.10).
- **Server → client events:**
  - `notification:new` `{ notification }` goes to `user:{recipientId}` when a notification is created. `notification` is the NotificationDTO as the recipient's list shows it (`post.likedByMe` is the recipient's). A notification the list would hide (5.7) is not sent.
  - `notification:unread_count` `{ count }` goes to `user:{id}` after a new notification or a mark-read.
  - Nothing is sent when a notification is removed (an undone action) or retyped (an accepted request's `FOLLOW_REQUEST` becoming a `FOLLOW`). The client picks up the change on its next fetch.
  - `feed:new_post` `{ postId, authorId }` goes to `user:{followerId}` for each follower when a top-level post is created. Replies send nothing, and neither does the author's own post to the author. The client increments the "N new posts" banner, and clicking it refetches the feed from the top.
  - `post:like_count` `{ postId, likeCount }` goes to the sockets in room `post:{id}` after a like or unlike that changed something. A repeated like or unlike sends nothing.
    - `likeCount` depends on the viewer (section 7), so each subscribed user gets their own count, counted as REST counts it.
    - A subscriber who can no longer see the post (blocked, unfollowed or deactivated since subscribing, or the post was deleted) gets nothing.
  - `post:deleted` `{ postId }` goes to the sockets in room `post:{id}` after a post or reply is deleted, the author's own included. It holds only the id of a post the subscriber already has, so it is one broadcast with no visibility check per viewer, unlike `post:like_count`.
  - Edits, new replies and reply counts are not pushed, to keep the page calm; the client picks them up on its next fetch.
- **Client → server events:** `post:subscribe` `{ postIds: string[] }` and `post:unsubscribe` `{ postIds }`, each with an acknowledgement callback.
  - `postIds` holds 1–100 UUIDs; repeated ids are ignored.
  - The client subscribes to the posts currently rendered, at most 100 per socket, and unsubscribes from posts it stops showing.
    - Changes made in one tick go out as one request, and a post shown in two places stays subscribed until both are gone.
    - Past 100, the most recently shown posts win (those just scrolled into view). Unsubscribes are sent before subscribes, so the cap is never crossed.
    - Every connect, reconnects included, starts with no rooms, so the client sends all of its posts again. It sends nothing while disconnected. A refused request is sent again with the next change or connect.
  - The server joins only the rooms for live posts the user can see (5.1). Deleted posts, hidden posts and unknown ids are skipped without an error.
  - The ack of `post:subscribe` is `{ postIds }`, the posts now subscribed. The ack of `post:unsubscribe` is `{ postIds }`, the posts left.
  - A refused request gets the error envelope `{ error: { code, message } }`, and nothing changes:
    - `VALIDATION_ERROR` for a malformed payload, or for a subscribe that would leave the socket in more than 100 post rooms;
    - `INTERNAL_ERROR` for a server fault.
- Emits happen in the service layer after the DB transaction commits. A failed emit is logged and never fails the request, since the action has already committed.
- Single process: no Redis adapter in v1.

## 9. Images and storage

### Storage

Uploaded images are stored as objects under a **key**, a path such as `avatars/{userId}-{random}.webp` or `posts/{authorId}-{random}.webp`. The database keeps only the key (`User.avatarPath`, `PostImage.key`), and each URL the API returns is built from it. `{random}` is 16 random hex characters, so a key is never reused and can't be guessed.

A driver, picked by `STORAGE_DRIVER` (section 13), holds the objects:

- **`local`** (the default, used in development, tests and E2E): files under `UPLOAD_DIR`. Express serves them publicly from `/uploads/<key>` with a one-year `immutable` cache header, and the Vite proxy forwards `/uploads`. Deleting only touches files directly inside a key's folder.
- **`s3`** (production): any S3-compatible bucket, through `@aws-sdk/client-s3`. Objects are written with `Content-Type: image/webp` and `Cache-Control: public, max-age=31536000, immutable`, and served by the bucket's public URL, `STORAGE_PUBLIC_URL/<key>`. The API mounts no `/uploads` route. The recommended target is Supabase Storage, through its S3 endpoint with `S3_FORCE_PATH_STYLE=true` and the project's region, and a bucket marked public. Its free plan covers 1 GB of files, 5 GB of egress and 5 GB of cached egress a month, and pauses a project after a week without enough database activity, until it is resumed from the dashboard; a paid plan doesn't pause. Cloudflare R2 (10 GB free and free egress, but it asks for payment details), Backblaze B2 and MinIO work the same way.

Objects are written before the database change that points at them and deleted after it commits. If the database change fails, the new objects are deleted again. A failed delete after commit is logged and never fails the request, and deleting a missing object counts as done.

### Processing

- Accepted types: JPEG, PNG and WebP. The type is checked by magic bytes through sharp, not by extension or the client's MIME type. A file that declares more than 50 megapixels, or can't be decoded, is refused.
- sharp applies the EXIF orientation, converts to WebP and strips all metadata (EXIF, GPS…).

### Avatars

- At most 2 MB, multipart field `avatar`. Center-cropped to 400×400.
- Key `avatars/{userId}-{random}.webp` (the seed uses `{userId}-seed.webp`, see section 4). The old object is deleted on replace or remove.
- The `avatarUrl` is the object's public URL. The frontend shows an initials fallback when there is none.

### Post images

- Up to 4 per post (`POST_MAX_IMAGES`), each at most 5 MB, in the multipart field `images` of `POST /posts`. The text fields are `content`, `parentId` and `alt[i]`, the optional alt text of image `i` (0–1000 code points after trim). More alt entries than images is a `400` on `alt`. Unknown text fields are ignored, as in JSON, but a body may hold at most 6 text fields of up to 16 KB each.
- Resized to fit inside 2048×2048 (never enlarged); the stored `width` and `height` are those of the result.
- Key `posts/{authorId}-{random}.webp`. Every image is checked and processed before any is stored, so a bad image stores nothing. The error is on `images` and names the image ("Image 2 must be a JPEG, PNG or WebP image").
- `PATCH /posts/:id` edits a post's images together with its text. `removeImages` lists the ids of images to remove and `describeImages` gives new alt text for images that stay; an id in both is removed. New images come in as they do on `POST /posts` (`images` with `alt[i]`) and go after the images kept, and an error naming one counts those first. A multipart edit writes the lists as `removeImages[0]`, `describeImages[0][id]` and `describeImages[0][alt]`, and may hold at most 17 text fields.
  - The result may have at most 4 images ("Attach at most 4 images"). An id that isn't on the post, such as an image already removed in another tab, is a `400` on `images` ("This post's images have changed. Reload and try again.").
  - An edit is all or nothing: a refused or failed one changes neither the text nor the images. Concurrent edits of one post run one after the other, so they can't pass the limit together. Removed images' objects are deleted once the edit has committed.
- Deleting a post deletes its images (5.2). Deactivation deletes nothing (5.8).

## 10. Rate limiting

These use express-rate-limit with an in-memory store and return a `429` with code `RATE_LIMITED`, a `Retry-After` header and the standard `RateLimit` / `RateLimit-Policy` headers. Every request counts toward a limit, whatever its outcome.

| Scope                          | Limit                    | Key             |
| ------------------------------ | ------------------------ | --------------- |
| POST `/auth/login`             | 5 / 15 min               | IP + identifier |
| POST `/auth/reactivate`        | 5 / 15 min               | IP + email      |
| POST `/auth/register`          | 5 / hour                 | IP              |
| POST `/auth/forgot-password`   | 3 / hour, plus 10 / hour | IP + email; IP  |
| POST `/auth/reset-password`    | 10 / 15 min              | IP              |
| POST `/auth/verify-email`      | 10 / 15 min              | IP              |
| POST `/auth/refresh`           | 60 / 15 min              | IP              |
| POST `/posts`                  | 30 / 15 min              | user            |
| PATCH `/posts/:id` (multipart) | as POST `/posts`, shared | user            |
| Like, unlike, follow, unfollow | 120 / 15 min, shared     | user            |
| PUT `/me/avatar`               | 10 / hour                | user            |
| PATCH `/me/email`              | 5 / hour                 | user            |
| POST `/me/email/verification`  | 3 / hour                 | user            |
| All `/api` but `/health`       | 300 / 15 min             | user or IP      |

- The global limit applies on top of a route's own limit.
- An edit that uploads images costs the same processing as a new post, so a multipart `PATCH /posts/:id` shares the `POST /posts` budget. A JSON edit has only the global limit.
- `POST /posts`, a multipart `PATCH /posts/:id` and `PUT /me/avatar` count a request before its upload is read, so a refused one costs no memory or processing.
- Keys:
  - "IP + identifier" and "IP + email" use the raw body field, trimmed and lowercased.
  - "User" limits run after `requireAuth`.
  - "User or IP" (global) runs before any route. It uses the user of a valid Bearer access token (checked by signature and expiry only) and otherwise the IP.
- IPv6 addresses are grouped by /56 subnet. Behind a reverse proxy, set `TRUST_PROXY` so the client IP comes from `X-Forwarded-For`.
- Each limit can be overridden through env as `RATE_LIMIT_<SCOPE>=<requests>/<window>` (section 13).
- Tests run with the real limits. Every limiter's store is emptied before each test, as the database is truncated.
- socket.io events aren't rate limited in v1. A `post:subscribe` costs one indexed query and can't put a socket in more than 100 post rooms, and connecting needs a valid access token.

## 11. Frontend

### Routing (React Router)

| Path                                                                        | Page                                                                                                  |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `/login`, `/register`, `/reactivate`, `/forgot-password`, `/reset-password` | auth (public-only)                                                                                    |
| `/verify-email`                                                             | email verification (works signed in or out, see 5.10)                                                 |
| `/`                                                                         | home feed + composer                                                                                  |
| `/search`                                                                   | user search                                                                                           |
| `/notifications`                                                            | notifications + follow requests section                                                               |
| `/settings`                                                                 | tabs: Profile, Account (username/email/password, deactivate), Privacy (private toggle, blocked users) |
| `/post/:id`                                                                 | thread view                                                                                           |
| `/:username`                                                                | profile, tabs Posts / Replies / Likes                                                                 |
| `/:username/followers`, `/:username/following`                              | lists                                                                                                 |

Reserved usernames (blocked at registration): `login, register, reactivate, forgot-password, reset-password, verify-email, search, notifications, settings, post, api, uploads, admin, me`.

### Architecture (no data-fetching library)

Paths below are relative to `apps/web/src/` (see the layout in section 3).

- `shared/api/`:
  - `session.ts`: the in-memory session store (`{ accessToken, user }`, never persisted), with `getSession`, `setSession` and `subscribe`. Whatever issues a session (login, register, refresh, a password change) calls `setSession`. `updateSessionUser(changes)` merges changes into the signed-in user (a saved profile, a new avatar), keeping the token, and does nothing once signed out.
  - `client.ts`: a fetch wrapper (`api.get/post/patch/put/delete`) that sends JSON, or a `FormData` body as multipart (the avatar upload, a post with images), attaches the bearer token and parses the error envelope into a typed `ApiError` (with `retryAfterSeconds` from `Retry-After`). A fetch that gets no response throws `NetworkError`.
  - On a 401 the client retries once: with a token another request refreshed meanwhile, otherwise after `refreshSession()`. A failed refresh, or a second 401, clears the session. The auth endpoints opt out (`retryOnUnauthorized: false`), since their 401 means bad credentials.
  - `refreshSession()` never overlaps, because rotation revokes a token family presented twice (section 6). Concurrent calls (and StrictMode's double effect) share one request. Tabs are serialized with the Web Locks API (`odin:refresh`), so a waiting tab sends the cookie the first one rotated.
  - A request whose response rotates the refresh cookie (the password change) passes `holdsRefreshLock`: it takes `odin:refresh` before reading the access token and keeps it until its response is in, so no refresh in any tab sends the cookie it revokes. Web Locks aren't reentrant, so a 401 inside the lock refreshes directly rather than through `refreshSession()`, which would wait for the lock the request holds.
- `features/auth`: `AuthProvider` mirrors the session store (`useSyncExternalStore`) and restores the session on boot with `/auth/refresh`. `useAuth()` exposes `status` (`loading | authenticated | anonymous`), `user`, `login`, `register` and `logout`. Logout always clears the session locally and shows a toast if the request failed.
  - `RequireAuth` guards the app: an anonymous visitor goes to `/login` with `state.from`, and returns there after signing in (in-app paths only). `PublicOnlyRoute` sends a signed-in user away from the auth pages.
  - Sign-in errors: a 401 shows "Incorrect email/username or password" above the form. `ACCOUNT_DEACTIVATED` redirects to `/reactivate` (5.8). Router state carries `from` and, when the identifier was an email (it contains `@`, which usernames can't), that email for the prefill. The password is never put in router state, since history state persists.
  - Account recovery: on success `/reactivate` signs the user in like a login, shows a "reactivated" toast and returns to `from`. The login page links "Forgot password?" to `/forgot-password`. The client checks for a new password (`validateNewPassword`, which also rejects the current one, and `validatePasswordConfirmation`) live in `packages/shared`.
- AppLayout: the sidebar ends in an account block (avatar, display name, `@username`, Log out). Below `md`, a top bar holds the brand and Log out. Profile (`/{username}`) is a nav item. The Notifications item carries the unread badge: a pill on the bell (capped at "99+", hidden at 0) and ", N unread" for screen readers. The count is fetched when the layout mounts, whenever the socket (re)connects, and after notifications are marked read or a follow request is settled. Between fetches it follows the `notification:unread_count` pushes, and a fetch answered after a push arrived is dropped, since the push is at least as recent. A failed count keeps the last one, with no toast.
- `shared/realtime/`: `SocketProvider` (inside `AuthProvider`) holds one socket per access token: a new token reconnects and signing out closes it, with the error handling of section 8. `useSocketEvent(event, handler)` listens to a server event while connected, and `useSocketConnect(handler)` runs on every (re)connect. `usePostSubscription(ids)` keeps posts subscribed while a component is mounted, through one `PostSubscriptions` registry per provider (section 8), which outlives any one socket.
- Hooks:
  - `usePaginatedList(fetcher)` handles cursor paging and loading/error states, keeping the first page's error so a page can tell a `403` or `404` apart. Its items are unique by id, `prepend` puts a post just published at the top, `remove` drops one just deleted, and `reload` starts again from the first page. The next page loads only when the user asks: a "View more" button below the list fetches one more page of 20 (the API default), shows a spinner and the list's "Loading more…" label while it loads, and is gone once there are no more pages. The first item of the batch it loads takes the focus (once per click, so a later reload leaves the focus alone), which also scrolls it into view. When an item is removed, the one that took its place (else the new last one, else the list's region) takes the focus. A failed first page shows "Try again" in place of the list, and a failed later page keeps the list and shows "Try again", which takes the focus, in place of the button.
    - The list shell (the labelled region, its spinner, error, empty state and View more button) is the shared `PagedList` component, used for every paged list (feed, replies, profile tabs, follow lists, notifications, follow requests, blocked accounts). Its `layout` is `cards` (each item on its own card: posts and notifications) or `grouped` (one card with dividers: the lists of people). A user in a list is a `UserListItem` (avatar, name, lock for a private account, `@username`), one link to their profile.
  - `useResource(fetcher)` loads one resource (e.g. a thread) with the same `loading | ready | error` states, the error kept for the caller to inspect, and `retry`. Requests are aborted on unmount. It has no reset: a page that switches resources keys its content by the id, so it mounts afresh.
  - `usePostSubscription(ids)` subscribes the posts a component shows (section 8) while it is mounted.
- Optimistic updates for like/unlike and follow/unfollow are handled by hand, with rollback on error.
- Live like counts are held per card: each like button subscribes its post and takes the `post:like_count` pushes for it, so every view of a post (feed, thread, profile tabs, notifications) is live without wiring each list. A push carries only the count, so `likedByMe` stays. A tombstone has no like button, so it isn't subscribed. The card takes `post:deleted` through the same subscription. Edits aren't pushed; a refetch shows them.
- The composer has a live character counter (280, counted in code points), and the submit button is disabled when the content is empty or over the limit.
  - The counter measures the trimmed text, as the API does, and shows the characters left: amber from 20 left, red and negative when over.
  - A published post shows a "Post published" toast, appears at the top of the feed and clears the composer, and focus returns to the text box. A server `VALIDATION_ERROR` on `content`, `images` or `alt` shows inline; any other failure is a toast, and the text and images are kept.
  - Images: an "Add images" button (`ImagePlus`) opens the file picker (JPEG, PNG or WebP, several at once). Each image shows as a thumbnail with "Remove image N" and a description button that opens a dialog for its alt text ("{n} characters left"). A file of another type or over 5 MB, or a fifth image, shows its error inline and isn't added. With an image the text may be empty. The post is sent as multipart, and nothing is uploaded before Post. The reply box has the same controls.
- HomePage new posts banner: each `feed:new_post` push counts its post once, and a post the feed already shows not at all. From 1 a "N new posts" pill (`ArrowUp`) sticks to the top of the column, inside a polite live region. A click loads the feed again from the first page and moves focus to the "Home" heading, which scrolls to the top. Pushes missed while disconnected aren't counted, and a reconnect refetches nothing.
- PostCard: the avatar and name link to `/{username}` (with a `Lock` for a private account), and the time links to `/post/{id}`. Times are compact: "now", "5m", "3h", then "Mar 3", with the year for an earlier year, and the full date and time as a tooltip. An edited post adds "edited · {time}". The reply count links to `/post/{id}`, where the replies are listed (not on the thread's focused post).
  - The like count is a toggle button (`Heart`, filled when liked; `aria-pressed`, named "Like, N likes"). A click likes or unlikes at once, then takes the server's `LikeResponse`, since others' likes may have moved the count. A failure (e.g. `EMAIL_NOT_VERIFIED`, or a `404` for a post deleted or hidden meanwhile) rolls back with a toast, and clicks while a request is in flight are ignored. Others' likes move the count live while the card is shown.
  - Images show below the text in a grid: one keeps its shape (capped in height), two side by side, three as one tall and two stacked, four as 2×2. Each has its alt text, reserves its space from `width` and `height`, and loads lazily. Each is a button that opens it in a dialog, fitted to the screen, with its alt text below. A post with no text shows only its images.
  - The viewer's own posts and replies have an Edit button (`Pencil`, "Edit post" or "Edit reply") at the end of the counts' row. It opens an editor in place of the text and images: a text box with the current text, focused with the caret at its end, the post's images as the composer shows them (a thumbnail each, with Remove and Alt text buttons), "Add images", the composer's character counter, Cancel and Save. The counts and like button stay. Nothing changes until Save, which sends the text and the image changes in one request (as multipart only when images are added); Cancel drops them all. Save is disabled while the text is invalid or nothing has changed (the text compared trimmed); the text may be emptied only while the post keeps an image. Success shows the saved text and images with the edited marker and a "Post updated" or "Reply updated" toast. A server error on `content` or about the images shows inline; any other failure is a toast, and the editor keeps the text and the image changes. Once the editor closes, the Edit button takes the focus. The edit is held per card, like the like state: another copy of the post on the page shows it after a refetch.
  - Beside Edit is a Delete button (`Trash2`, "Delete post" or "Delete reply"), hidden like it while the editor is open. It asks first in a dialog ("Delete post?", "This can't be undone. Any replies will stay visible."). Confirming waits for the server, then shows a "Post deleted" or "Reply deleted" toast; a `404` counts as deleted, and any other failure is a toast that keeps the post. The feed and the profile tabs drop the post. In a thread, and above a reply on a profile, it turns into a tombstone, which takes the focus (see ThreadPage for posts without replies). Where the post is shown elsewhere (to others, or in the author's other tabs), `post:deleted` turns its card into a tombstone in place: no toast, nothing leaves a list, no count changes, and the focus moves (to the tombstone) only if it was in the card. The next refetch drops it. The deleting tab leaves the push to its own request's answer.
  - A deleted post renders as a tombstone: "This post was deleted", with no author, content, images or counts, and a "View thread" link to `/post/{id}` (its replies live there; no link on a post deleted while shown that had none).
  - A thread's focused post is marked `aria-current="page"`, shows its full date and time instead of a link to itself, and has larger text.
- Pages with a top bar use the shared `PageHeader`: Back (in-app history, else `/`) and the `h1`, with an optional subtitle.
- ThreadPage (`/post/:id`, spec 5.2): a `PageHeader` titled "Post"; the ancestors root first, then the focused post, then its replies oldest first as an `PagedList` ("No replies yet" when empty). The thread and the first page of replies load in parallel. Ancestors and replies are `ThreadPostCard`s: a placeholder "This post is unavailable" (no link) for an `UnavailablePost`, else a `PostCard`. A post's time link focuses it, and the page content is keyed by the id so a new post loads afresh. With ancestors above it, the focused post is scrolled into view. A `404` (or a `400` for a malformed id) shows "Post not found"; any other failure shows "Try again".
  - Reply box: the composer in reply mode, between the focused post and its replies ("Reply to @{username}", placeholder "Post your reply", a Reply button), with the same counter, validation and errors. There is none on a tombstone. A published reply shows a "Reply posted" toast, goes to the top of the replies (out of order until a reload) and adds one to the focused post's reply count. It is disabled while unverified (5.10).
  - Deleting: a reply the viewer deletes takes one off the focused post's reply count, and leaves the list if it has no replies. A deleted focused post keeps its page as a tombstone, without the reply box, while it has replies; with none the page goes Back (in-app history, else `/`), unless the viewer has already left it. A focused post deleted elsewhere becomes a tombstone without the reply box, and the viewer stays on the page either way.
- ProfilePage (`/:username`, spec 5.1, 5.4, 5.5): a `PageHeader` with the display name and the post count, then the header (avatar, name with a `Lock` for a private account, `@username`, "Follows you", bio, join date, and the Following / Followers counts) and the viewer's action: "Edit profile" (to `/settings`) on their own profile, Unblock for a user they block, else `FollowButton` and Block. The content is keyed by the username, so another profile loads afresh.
  - Below the header: the tabs Posts / Replies / Likes (local state, opening on Posts), each an `PagedList` loaded when selected. A reply shows below the post it answers, a tombstone or "unavailable" placeholder as in a thread. Deleting one of the profile owner's posts or replies lowers the post count.
  - A private account the viewer doesn't follow shows "These posts are protected" instead, and a user the viewer blocks "You blocked @{username}"; neither requests a tab, and their counts aren't links to the lists.
  - A `404` (or a `400` for a malformed username) shows "This account is unavailable", the same for an unknown, deactivated or blocking user; any other failure shows "Try again".
- FollowButton: "Follow", or "Request to follow" for a private account; then "Following" or "Requested", which unfollows or cancels the request. The update is optimistic: the button and the follower count change at once, then take the server's `state` (an account that went private meanwhile turns a follow into a request), and a failure rolls back with a toast. Unfollowing a private account hides its content at once.
- Block (spec 5.5): an icon-only `Ban` button ("Block @{username}") opens a confirmation, "Block @{username}?", which says what blocking does, with Cancel and Block. Unblock needs no confirmation. Both wait for the server rather than updating optimistically, since unblocking reveals content the API refuses until the block is gone; the button is disabled meanwhile, and a failure shows a toast and changes nothing. A block then drops the follows and requests between the two (the follower and following counts, "Follows you" and the follow state) and shows "You blocked @{username}". An unblock restores no follows: a public account shows its tabs and Follow, a private one "These posts are protected".
- Follow lists (`/:username/followers`, `/:username/following`): a `PageHeader` with `@username`, links between the two lists, then an `PagedList` of `UserListItem`s, newest follow first. A `403` shows "These lists are protected" and a `404` "This account is unavailable".
- SearchPage (`/search`, spec section 7): an `h1` "Search" and a search form with the "Search people" box (at most 50 characters). Results follow the typing after a 300 ms pause, or at once on Enter. The trimmed query is kept in the URL as `?q=` with a replace navigation, so Back from a profile restores the results and the history keeps one entry; a `q` in the URL is trimmed and cut to 50 characters. An empty box shows "Find people" and sends no request. The results are up to 20 `UserListItem`s, ordered by username, with no paging; none shows "No accounts found", and a failure "Try again". Opening the Search nav item while on the page clears the search.
- NotificationsPage (`/notifications`, spec 5.7): an `h1` "Notifications" and the tabs All / Follow requests (local state, opening on All; each tab mounts afresh, so a request settled on one shows up changed on the other).
  - All: an `PagedList` of notifications, newest first ("No notifications yet" when empty). Each row has its type's icon, the actor's avatar and name linked to their profile, the sentence ("liked your post", "replied to your post", "followed you", "requested to follow you", "accepted your follow request") and the compact time. A like shows the liked post's text as plain text (its URLs would be links inside a link), clamped to two lines and linking to `/post/{id}` ("Photo" or "N photos" for a post with no text); a reply shows the reply as a `PostCard`; a follow request has a "Review requests" button that opens the Follow requests tab. Rows unread on arrival are tinted with a dot and "New" for screen readers.
  - As each page loads, the ids of its unread notifications are marked read (each id once, StrictMode included), then the badge's count is refetched. A failure shows no toast: the badge stays, and those ids are sent again with the next page.
  - A `notification:new` push while the All tab is open adds the notification at the top, unread, and it is marked read like the rest. No toast is shown for a new notification anywhere. The Follow requests tab doesn't update live.
  - Follow requests: an `PagedList` of `UserListItem`s with Accept and Reject ("No pending requests" when empty). Both wait for the server, with the buttons disabled meanwhile; a settled row replaces its buttons with "Accepted" or "Removed", which takes the focus. A `404` on accept (the request was cancelled or the requester left) shows "No longer pending"; any other failure shows a toast and keeps the buttons.
- SettingsPage (`/settings`, spec 5.8): an `h1` "Settings" and the tabs (local state, opening on Profile). B13 builds Profile, B14 Account and B15 Privacy; B16 adds Deactivate to Account; B17 builds Appearance.
  - Profile: the avatar first, then a form with "Display name" and "Bio" (a text box with "{n} characters left", counted on the trimmed text in code points, as the API counts) and Save, filled from `GET /me` (a spinner, then the form or "Try again"). Save sends both fields to `PATCH /me`; the client checks them first (`validateDisplayName`, `validateBio`). Success shows "Profile saved", puts the saved (trimmed) values back in the form and updates the session's user, so the account block follows. A server field error shows on its field; any other failure is a toast, and the text is kept.
  - Avatar: the current avatar (`lg`), "Change avatar" (`Camera`), which opens the file picker (JPEG, PNG or WebP), and "Remove avatar" while there is one. A chosen file uploads at once (`PUT /me/avatar`), with no preview; Remove deletes at once, with no confirmation. Both wait for the server, with the buttons disabled and the one in flight spinning. A file of another type or over 2 MB (`validateAvatarFile`) or one the API rejects shows its error below the buttons and sends nothing more; any other failure is a toast and changes nothing. Success updates the session's user and shows "Avatar updated" or "Avatar removed".
  - Account: four sections, Username, Email, Password and Deactivate, each its own form with a "Current password" field. It fetches nothing: what it shows comes from the session's user, and each save puts the API's answer back into the session, so the Profile link, the account block and the verify banner follow. A wrong current password shows on that field and a `409` on the name or address; any other failure is a toast, and the text is kept.
    - Username: filled in with the current name, then Save (`PATCH /me/username`). The client checks `validateUsername`, and refuses the current name ("This is already your username") rather than sending it. Success shows "Username changed" and clears the password.
    - Email: the address with its status (see Email verification below), then "New email" and "Change email" (`PATCH /me/email`). The client checks `validateEmail` and refuses the current address ("This is already your email"); Cancel is the way to drop a pending change. Success shows "Verification email sent to {address}" (the pending address, or the new one an unverified account switched to) and clears the form. Cancel (`DELETE /me/email/pending`) waits for the server, disabled meanwhile, then shows "Email change cancelled"; a failure is a toast and keeps the pending address.
    - Password: "Current password", "New password" and "Confirm new password", checked like reactivation, then "Change password" (`PATCH /me/password`, holding the refresh lock). The returned session replaces the current one, so this tab stays signed in, and "Password changed. Other devices were signed out" is shown.
    - Deactivate: what deactivating does ("Your profile, posts, replies and likes will be hidden from everyone, and you'll be signed out everywhere. Your username stays reserved. To come back, log in and reactivate your account."), then "Current password" and "Deactivate account" (danger). Once the field is filled in, a dialog asks "Deactivate your account?" ("You'll be signed out on every device. You can reactivate by logging in again.") with Cancel and "Deactivate"; Cancel sends nothing and keeps the password. Confirming closes the dialog and sends `POST /me/deactivate`, with the button spinning. Success clears the session, so the tab goes to login like a logout (signing in again, through reactivation, returns to Settings), and shows "Account deactivated". The revoked refresh cookie is cleared by the next refresh's `401` (5.8).
  - Privacy: two sections, Private account and Blocked accounts.
    - Private account: a "Private account" switch, "Only people you approve can see your posts, replies and likes.", showing the session's user (it fetches nothing). Turning it on saves at once (`PATCH /me` with `{ isPrivate: true }`). Turning it off first asks "Make your account public?" ("Anyone will be able to see your posts. Pending follow requests will be accepted.") with Cancel and "Make public", since going public accepts every pending request (5.4). A save waits for the server, with the switch disabled, then puts the answer into the session's user and shows "Your account is now private" or "Your account is now public"; a failure is a toast and the switch keeps its state.
    - Blocked accounts: an `PagedList` of `UserListItem`s from `GET /me/blocks`, each with Unblock ("No blocked accounts" when empty). Unblock waits for the server, with the button spinning; success replaces it with "Unblocked", which takes the focus, and the row stays until the tab is opened again. A failure is a toast and keeps the button.
  - Appearance: a "Theme" section with three radios, System ("Match your device's setting"), Light and Dark. The choice belongs to the device, not the account (see Layout), so it fetches and sends nothing: a choice applies at once, with no Save and no toast.
- Email verification (5.10):
  - While `emailVerified` is false, AppLayout shows a `VerifyEmailBanner` at the top: "Verify {email} to post and interact. Resend email". A resend answered with `409` (nothing to verify, e.g. verified on another device) refetches the current user, which hides the banner.
  - The composer and reply box are disabled, with a hint pointing to the banner. Like and follow buttons stay enabled; an `EMAIL_NOT_VERIFIED` response rolls back the optimistic update and shows the error toast.
  - Settings → Account shows the email's status: a "Verified" badge (`BadgeCheck`), or "Unverified" with "Resend email". A pending change shows "Pending: {pendingEmail}" with "Resend email" and Cancel.
- Forms validate on the client with the small validator functions in `packages/shared` (e.g. `validateUsername`, `validatePassword`), which use the same constants as the API. Server `VALIDATION_ERROR` and `CONFLICT` details are mapped back onto form fields, because the server stays the source of truth.
  - `shared/hooks/useForm` holds the values, the field errors (it focuses the first invalid field), a form-level error and the submitting flag. Other failures go to `notify.fromApiError`. Fields use `shared/ui/TextField` (or `TextAreaField`), whose error or hint is its `aria-describedby`. `reset(values)` replaces the values after a save.
- Layout: responsive Tailwind.
  - Desktop has a left nav sidebar and a center column.
  - Mobile has a bottom tab bar.
  - Theme: System (the default), Light or Dark, chosen in Settings → Appearance and kept per device in `localStorage` (`odin:theme`; System removes the key). System follows `prefers-color-scheme`, live. Tailwind's `dark:` variant follows a `dark` class on `<html>`, which a small inline script in `index.html` sets before first paint, so the wrong theme never flashes, and `shared/theme` keeps it up to date (including a choice made in another tab). Signed-out pages use the device's choice too. The root's `color-scheme` matches, so native controls and scrollbars follow.
  - Semantic HTML, labelled controls and visible focus states.

### Brand

The brand guide (Figma Make "Odin App Branding") is the source for colour, type, the mark and voice. In the product the brand stays quiet: Ash underneath, Snow cards for content, Feather only where you can act, and Mead for unread.

- Palette: Feather `#3B30E6` (primary), Raven `#16132A` (text, dark surfaces), Ash `#ECEAF2` (background), Snow `#FAF9FC` (cards), Sheen `#9B93FF` (selection, links on dark), Mead `#F5B83D` (the eye: unread badges and dots only).
- Components use semantic tokens from `index.css`, which `.dark` swaps, rather than a light and a `dark:` colour each:

| Token                          | Light                           | Dark                            |
| ------------------------------ | ------------------------------- | ------------------------------- |
| `canvas` (page)                | Ash                             | Raven                           |
| `surface` (cards, dialogs)     | Snow                            | Dusk `#221E3D`                  |
| `ink` / `ink-muted`            | Raven / 70%                     | Snow / 68%                      |
| `line` / `line-strong`         | Raven 10% / 25%                 | Snow 10% / 25%                  |
| `accent` (links, focus, tabs)  | Feather                         | Sheen                           |
| `mark` (the logo)              | Feather                         | Snow                            |
| `primary` / `on-primary`       | Feather / Snow                  | Feather / Snow                  |
| `highlight` / `on-highlight`   | Mead / Raven                    | Mead / Raven                    |
| `danger`, `warning`, `success` | red-700, amber-700, emerald-700 | red-400, amber-400, emerald-400 |

- Dusk is derived: the guide has no dark raised surface. Feather on Raven is too dark to read (2.4:1), so the dark accent is Sheen.
- Type: Schibsted Grotesk (variable, self-hosted with `@fontsource-variable/schibsted-grotesk`) for everything. Page titles are extrabold with tight tracking, section titles bold.
- The mark (two ravens around a Mead eye) and the lockup (the mark, then "odin") are `shared/ui` components, decorative where the page names Odin anyway. The sidebar shows the mark until `lg`, then the lockup; the mobile top bar and the signed-out pages show the lockup. The boot loader plays the mark's intro once (the ravens circle in, the eye opens), still under `prefers-reduced-motion`.
- Layout: the column sits on the canvas. The composer, each post and notification, the profile header, settings sections and the signed-out form are rounded Snow cards; lists of people are one card with dividers. The focused post of a thread has an accent ring, an unread notification an accent tint and a Mead dot.
- Icons: the favicon (SVG and ICO), Apple touch icon, PWA icons and `site.webmanifest` (theme Feather, background Ash) live in `apps/web/public`, from the guide's icon set.
- Voice: plain words, no apologies. The empty feed says "Follow a few people to fill your feed."; a failure the client can't name says "That didn't work. Try again."

### Icons (Lucide)

- Icons come from `lucide-react`, imported one by one (e.g. `import { Heart } from 'lucide-react'`) so unused icons are left out of the bundle.
- Default size is 20px, with `strokeWidth` 1.8 (the weight of the brand's interface icons). Icons use `currentColor`, so Tailwind text colours style them.
  - These defaults are set once in a small `shared/ui/Icon.tsx` wrapper (or on each icon), not left to Lucide's built-in default of 2.
- Icon-only buttons need an `aria-label`. Decorative icons get `aria-hidden="true"`.
- Suggested mapping:

| Place                       | Icon                           |
| --------------------------- | ------------------------------ |
| Home                        | `House`                        |
| Search                      | `Search`                       |
| Notifications               | `Bell`                         |
| Profile                     | `User`                         |
| Settings                    | `Settings`                     |
| Log out                     | `LogOut`                       |
| Like                        | `Heart` (filled when liked)    |
| Reply                       | `MessageCircle`                |
| Post menu                   | `Ellipsis`                     |
| Edit                        | `Pencil`                       |
| Delete                      | `Trash2`                       |
| Private account badge       | `Lock`                         |
| Follow / requested          | `UserPlus` / `UserCheck`       |
| Block                       | `Ban`                          |
| Avatar upload               | `Camera`                       |
| Forgot / reset password     | `KeyRound`                     |
| Verify email (banner, page) | `MailCheck`                    |
| Back                        | `ArrowLeft`                    |
| Loading                     | `LoaderCircle` (animated spin) |
| "New posts" banner          | `ArrowUp`                      |

### Toasts (sonner)

- One `<Toaster />` (`shared/ui/Toaster.tsx`) is mounted in `app/` providers. Position: `top-center` on every screen size; below 600px sonner spans the full width. It takes the theme on screen (the choice, or the OS scheme for System).
- A small wrapper, `shared/ui/toast.ts`, exposes `notify.success`, `notify.error` and `notify.fromApiError(err)` (added with the API client in B2, since it needs `ApiError`).
  - `fromApiError` maps error codes to friendly messages. For `RATE_LIMITED` it shows "Slow down — try again in N s", using `Retry-After`. For `EMAIL_NOT_VERIFIED` it shows "Verify your email address for full access". A `NetworkError` shows "Can't reach the server. Check your connection."; any other `ApiError` shows its message.
  - Features call the wrapper rather than importing `sonner` directly, which keeps styling and messages consistent.
- **Use toasts for:**
  - Success confirmations: post published, post updated, post deleted, settings or profile saved, avatar updated or removed, password changed, password reset, account deactivated or reactivated, email verified, verification email sent.
  - Failures of background or optimistic actions: a like, follow, block or post action that failed and was rolled back.
  - Network errors and rate limits.
- **Don't use toasts for:**
  - Form field validation errors, which show inline next to the field.
  - Incoming real-time notifications, which update the bell badge and list instead.
  - The "new posts" banner, which is its own component.
- Duration: about 3 s for success and about 5 s for errors. Identical messages are de-duplicated using an `id`.

## 12. Security notes

- Passwords are hashed with bcrypt (cost 12). Because bcrypt only uses the first 72 bytes of input, passwords are capped at 72 bytes (minimum 8 characters), and both the API validator and the shared form check enforce this. Login timing is equalized for unknown users by comparing against a dummy hash.
- **Normal password rules:** 8 characters to 72 bytes, with at least one lowercase letter, one uppercase letter, one digit and one symbol (the defaults of validator.js's `isStrongPassword`). The classes are Unicode-aware: a symbol is any character that isn't a letter or a digit, a space included. They apply wherever a password is set (registration, password change, reactivation, reset), through the shared `validatePassword` that both the API and the web forms run; login only checks presence, so an older password keeps working. A weak password is `400 VALIDATION_ERROR` on its field.
- Password reset (5.9):
  - The request endpoint gives the same response whether or not an account matches.
  - Tokens are random, stored only as hashes, single-use and expire after 30 minutes.
  - A reset signs the account out everywhere and sends a "password changed" email.
  - The old password keeps working until a link is actually used.
  - Reset links only go to the account's current `email`, never to a `pendingEmail`.
- Email verification (5.10):
  - Tokens are random, stored only as hashes, single-use, bound to one address, and expire after 24 hours.
  - A new address only replaces the current one after its link is clicked, and the old address is notified of the request. Combined with the current-password requirement, a hijacked session can't silently move the account to an attacker's inbox.
  - The verify endpoint needs no auth, but a token can only ever verify the address it was issued for.
- `helmet` sets security headers on every response (API, local uploads and errors) with its defaults: a same-origin CSP, `Cross-Origin-Resource-Policy: same-origin`, HSTS, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff` and `X-Frame-Options: SAMEORIGIN`.
- Every `/api` response is sent with `Cache-Control: no-store`, since responses are per-user and some carry access tokens. Uploaded images keep their long-lived `immutable` cache header.
- socket.io messages are capped at 16 KB (section 8). The socket.io server sends no CORS headers; sockets authenticate with a token in the handshake, never a cookie, so a cross-site page can't open one as the user.
- CORS is not needed in dev (proxy). In prod, serve the SPA from the same origin.
- The refresh cookie is `SameSite=Strict` and path-scoped, and the refresh endpoint only returns an access token in the body, which mitigates CSRF.
- All authorization checks (visibility, blocks, ownership) live in each feature's `*.service.ts`, not in routes or controllers. The visibility rules are defined once, in `core/visibility.ts`.
- Post content is rendered as plain text. Newlines are preserved, URLs are auto-linked with `rel="noopener noreferrer nofollow"`, and there is no HTML. Only `http://` and `https://` URLs are linked. Trailing punctuation and an unbalanced `)` stay outside the link.
- With the `s3` driver, images load from `STORAGE_PUBLIC_URL`, another origin (for Supabase, `https://<PROJECT_REF>.supabase.co`): whatever serves the SPA in production must allow it in the CSP's `img-src`.
- Secrets come from `.env`. `.env.example` is committed. The API only writes and deletes objects in the one bucket, so limit its credentials to that where the service can. Supabase's S3 keys can't be limited: they reach every bucket in the project and bypass its access policies, so they stay on the server, and the project holds no unrelated buckets.
- Accepted risks in v1:
  - An access token stays valid for the rest of its 15-minute lifetime after a sign-out everywhere. Refresh tokens and sockets end at once.
  - socket.io events aren't rate limited (section 10).
  - Images are public: anyone holding an image URL can load it, without signing in, a private account's images included, and a deactivated account's images stay at their URLs. The URLs carry 64 random bits and are only handed out to viewers who can see the post or profile.
  - `npm audit` reports a ReDoS advisory in `effect`, which Prisma's CLI and config loader use. It never handles request input, and the only fix offered downgrades Prisma to 6.

## 13. Configuration

`.env` keys:

- `DATABASE_URL`, `DATABASE_URL_TEST`, `DATABASE_URL_E2E` (Playwright only, section 14)
- `JWT_ACCESS_SECRET`
- `ACCESS_TOKEN_TTL=15m`, `REFRESH_TOKEN_TTL_DAYS=30`
- `UPLOAD_DIR=./uploads`
- `STORAGE_DRIVER=local` (`local` or `s3`, section 9). For `s3` these are required: `S3_ENDPOINT` (for Supabase, `https://<PROJECT_REF>.storage.supabase.co/storage/v1/s3`), `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` and `STORAGE_PUBLIC_URL` (the bucket's public base URL, no trailing slash; for Supabase, `https://<PROJECT_REF>.supabase.co/storage/v1/object/public/<BUCKET>`). Optional: `S3_REGION=auto` and `S3_FORCE_PATH_STYLE=false`; Supabase needs both set, to the project's region and `true`. The API refuses to start with `s3` and any of them missing.
- `PORT=3000`
- `NODE_ENV`
- `APP_URL=http://localhost:5173` (used to build links in emails)
- `SMTP_HOST=localhost`, `SMTP_PORT=1025`, `SMTP_USER`, `SMTP_PASS`, `SMTP_SECURE=false`
- `MAIL_FROM="Odin <no-reply@odin.local>"`
- `RESET_TOKEN_TTL=30m`
- `VERIFY_TOKEN_TTL=24h`
- `TRUST_PROXY=0` (the number of proxy hops to trust for the client IP; 0 trusts none)
- `SEED_PASSWORD` (optional, the password of every seeded account; see section 4)
- Rate limit overrides (section 10), as `<requests>/<window>`:
  - `RATE_LIMIT_LOGIN=5/15m`, `RATE_LIMIT_REACTIVATE=5/15m`, `RATE_LIMIT_REGISTER=5/1h`;
  - `RATE_LIMIT_FORGOT_PASSWORD_EMAIL=3/1h`, `RATE_LIMIT_FORGOT_PASSWORD_IP=10/1h`, `RATE_LIMIT_RESET_PASSWORD=10/15m`;
  - `RATE_LIMIT_VERIFY_EMAIL=10/15m`, `RATE_LIMIT_REFRESH=60/15m`, `RATE_LIMIT_POSTS=30/15m`;
  - `RATE_LIMIT_LIKES_FOLLOWS=120/15m`, `RATE_LIMIT_AVATAR=10/1h`;
  - `RATE_LIMIT_EMAIL_CHANGE=5/1h`, `RATE_LIMIT_EMAIL_RESEND=3/1h`, `RATE_LIMIT_GLOBAL=300/15m`.

**Local dev email:** install [Mailpit](https://mailpit.axllent.org) (a single binary) and run `mailpit`. The default SMTP settings above point at it. Every email the app sends shows up in its inbox at http://localhost:8025, and nothing is delivered for real.

## 14. Testing

- **Location:** unit and integration tests sit next to the code in their feature folder (`features/<name>/*.test.ts(x)`). The shared test setup lives in `apps/api/test/`, and the Playwright specs in `e2e/`.
- **API:** Vitest + Supertest against a dedicated test database (`DATABASE_URL_TEST`). Migrations are applied once per run and tables are truncated between tests. Test factories in `apps/api/test/` use Faker for default field values; tests override the fields they assert on, and each test file seeds Faker so failures can be reproduced. Coverage:
  - auth (register, login, refresh rotation, reuse detection, logout, deactivate)
  - reactivation: success sets the new password; wrong email or password gives 401; an active account gives the generic 401; a new password equal to the current one is rejected; the old password stops working
  - password reset, with a capturing mail transport (an in-memory stub installed through `setMailTransport` from `core/mail` before every test, so no test opens an SMTP connection):
    - the same generic 200 for a match, a wrong username and an unknown email;
    - an email is sent only on a match;
    - a token works once, and an expired token is rejected;
    - a new request invalidates the previous token;
    - a reset revokes all refresh tokens and reactivates a deactivated account;
    - the old password keeps working until the link is used;
    - a reset sets `emailVerifiedAt` on an unverified account;
    - rate limits.
  - email verification, with the same capturing mail transport:
    - register sends a verification email and leaves the account unverified;
    - gated routes (post, reply, edit, like, follow) return `403 EMAIL_NOT_VERIFIED` until verified, and ungated routes still work;
    - a token works once; expired and superseded tokens give `400 INVALID_VERIFICATION_TOKEN`;
    - resend invalidates the previous link, and returns `409` when there is nothing to verify;
    - an email change on a verified account sets `pendingEmail`, emails the new address and notifies the old one; login and reset keep using the old address until the link is clicked, which then swaps it;
    - an email change on an unverified account replaces the address directly;
    - verifying a pending address that another account took in the meantime gives `409`;
    - cancelling a pending change invalidates its link;
    - rate limits.
  - posts (create, reply, edit, delete/tombstone, the 280 limit)
  - visibility (private, blocked, deactivated)
  - follows and requests
  - likes
  - notifications (creation, removal, no self or blocked)
  - feed contents and order
  - pagination
  - rate limits (a sample)
  - avatar upload validation
  - post images: up to 4 in order with alt text and dimensions, image-only posts, each upload error, nothing stored for a refused post, images removed with their post
  - editing images: removing, describing and adding, alone and together, a text-only edit keeping them, the limit (concurrent edits included), an unknown or foreign image id, nothing changed or left behind by a failed edit, the rate limit on multipart edits
  - storage: the local driver through the tests above; the S3 driver against a fake client (commands, keys, headers, public URLs), so no test touches a bucket
- **Socket:** integration tests with socket.io-client: auth handshake, `notification:new`, `feed:new_post`, `post:like_count`, `post:deleted`, and subscription visibility checks.
- **Web:** Vitest + React Testing Library, with MSW (`msw/node`) faking the API at the fetch level (unhandled requests fail the test; a refresh answers 401 unless a test signs in). Tests cover the composer (counter, limits and the disabled state while unverified), the VerifyEmailBanner (shown only while unverified, resend), PostCard (tombstone, edited marker, optimistic like, and rollback with an error toast), the API client refresh/retry logic, the session (bootstrap, a single refresh under StrictMode, logout), the login and register forms, the thread view (ancestors, focused post, tombstones, unavailable placeholders, paginated replies, not found), the profile (header, tabs, the private-view and blocked states, unavailable), blocking (confirm, cancel, unblock, failure), the follow button (optimistic follow and request, reconcile, rollback), the follow lists, search (debounce, the query in the URL, no matches, failure), notifications (each type, marking shown notifications read once, later pages, empty, failure), follow requests (accept, reject, withdrawn, failure), the unread badge (count, "99+", none at 0 or on failure, a pushed count, a refetch on connect, a push winning over a fetch in flight), live notifications (a pushed one added at the top and marked read, never twice), post subscriptions (batched, ref-counted, capped at the 100 most recent, sent again on every connect, a refused one retried), live like counts, the new posts banner (counted once per post, a shown post left out, a click reloading from the top), editing posts (only the viewer's own, replies included, Save disabled for invalid or unchanged text, the saved text and edited marker, reply count and like kept, removing, describing and adding images, JSON or multipart, Cancel, server errors, the focus), deleting posts (only the viewer's own, the confirm dialog and Cancel, a `404` as deleted, a failure, a post leaving the feed and the profile tabs, the post count, tombstones and the reply count in a thread, going back from a deleted post, the focus), posts deleted elsewhere (a tombstone in place in the feed and a thread, the reply box gone, the focus left alone, the deleting tab's own push), post images (adding, removing and describing images in the composer, a refused file or a fifth image, an image-only post, the multipart body, a server error inline, the grid for 1–4 images, the viewer, none on a tombstone, the excerpt of an image-only post), profile settings (the form filled from the server, client and server field errors, a save updating the account block, avatar upload and removal, a refused file, buttons disabled in flight), account settings (client checks for each form, a wrong current password and a taken name or address on their fields, a renamed account's Profile link, the email status, pending and cancel, an unverified address replaced at once, the new session after a password change, a request holding the refresh lock and refreshing inside it, and deactivation: the password required, the confirm dialog and Cancel, a wrong password on its field, signed out after success) and the socket provider (connect per token, close on sign-out, a refused handshake refreshed once, other refusals retried, a server disconnect refreshed). Tests never open a real socket: a fake (`test/fakeSocket.ts`) stands in for `connectSocket`, and a test plays the server.
- **E2E (Playwright):** `npm run test:e2e` (config in `e2e/playwright.config.ts`) runs against the dev servers on their own ports (API `3100`, web `5174`, so a running `npm run dev` is untouched) and their own database, `DATABASE_URL_E2E`, and their own Mailpit (SMTP `1126`, web and REST API `8126`, bound to `127.0.0.1`), so E2E mail never reaches the dev inbox, and their own `UPLOAD_DIR` (`e2e/uploads`, gitignored), so the seeded avatars and the avatar spec never touch the dev ones. Global setup migrates the database and runs the seed script on every run. Flows that change a password register a fresh account through the API, so the seeded users stay unchanged. The E2E API raises the login limit (`RATE_LIMIT_LOGIN=50/15m`), since the specs log the seeded users in more than 5 times per run, and the refresh limit (`RATE_LIMIT_REFRESH=300/15m`), since every page load refreshes once and the specs load more than 60 pages from one IP. Flows:
  1. Register → the verify banner shows and the composer is disabled → fetch the verification email through Mailpit's REST API → open the link → post → see it in the feed.
  2. User B follows A → A posts → B sees the "new posts" banner and the post.
  3. B likes and replies → A gets live notifications.
  4. A goes private → C requests → A accepts → C sees posts.
  5. A blocks B → B sees "unavailable".
  6. Deactivate in Settings → login (redirected to `/reactivate`) → enter email, current password and new password → signed in. The old password then fails and the new one works.
  7. "Forgot password?" → submit email + username → fetch the reset email through Mailpit's REST API → open the link → set a new password → redirected to login → log in with the new password. The old password then fails.
  8. Settings → change email → settings shows it as pending → open the link from Mailpit → log out → log in with the new email works and the old email fails.

  Flow 8 registers a fresh account through the API and verifies it through Mailpit first, since only a verified address gets a pending change. The same account then changes its password in Settings, reloads (the session comes back from the new cookie), and finds only the new password works.

  Seeded users are already verified (5.10), so flows 2–7 are unaffected by the gate.

## 15. Suggested build order

Build the API to completion first (Phase A), then build the web app against the finished API (Phase B).

Each step covers one feature: roughly one feature folder or one `core/` module, with its tests. A step is one reviewable change: the `packages/shared` constants and types it needs, the implementation, and any spec refinements. Steps are numbered by phase (A1, B1…) so references stay stable.

### Phase A: API (`apps/api` + `packages/shared`)

- **A1. Scaffold:**
  - root npm workspaces;
  - ESLint + Prettier, using the root config (the React plugins are added in B1);
  - `packages/shared`: constants, types and validators;
  - the `apps/api` skeleton: `app.ts`, `server.ts`, and in `core/` the config, db, errors, `validate` and `errorHandler`;
  - the full Prisma schema (including `emailVerifiedAt` and `pendingEmail`), migrations and the Faker seed script (see section 4);
  - test setup in `apps/api/test/`: DB reset, factories and auth helpers.
- **A2. Auth:** register, login, refresh rotation with reuse detection, logout, and `requireAuth`. The verification gate isn't applied until A15.
- **A3. Posts + feed:**
  - create, reply, edit and delete (tombstones);
  - threads and replies;
  - the home feed;
  - `core/pagination`;
  - a first version of `core/visibility` that covers deactivated users only.
- **A4. Users + follows:** profiles, user search, public follows, follower/following lists, the Posts and Replies profile tabs, and avatars (multer + sharp, static `/uploads`). Following a private account already stores a `FollowRequest`; accepting and rejecting requests come in A8, and the Likes tab in A6.
- **A5. Notifications (REST):**
  - `features/notifications`: the list, the unread count and mark-read;
  - create and remove functions exported from its `index.ts` for other features to call;
  - `FOLLOW` and `FOLLOW_REQUEST` from follows, removed on unfollow or a cancelled request;
  - `REPLY` from posts, removed when the reply is deleted;
  - no notifications for self-actions. The blocked-pair rule comes in A9.
- **A6. Likes:**
  - `features/likes`: like and unlike (both idempotent);
  - `likeCount` and `likedByMe` in PostDTO;
  - likes are removed when a post is deleted;
  - the `LIKE` notification;
  - the profile Likes tab.
- **A7. Profile settings:** `GET /me` and `PATCH /me` (display name, bio, the private toggle).
- **A8. Private accounts + follow requests:**
  - visibility rule 3 (5.1): private content needs a follow;
  - hidden posts, replies, likes and follow lists on a private profile seen by a non-follower;
  - `GET /me/follow-requests`, accept (with `FOLLOW_ACCEPTED`) and reject;
  - pending requests are auto-accepted when an account goes public.
- **A9. Blocking:**
  - `features/blocks`: block, unblock and `GET /me/blocks`;
  - blocking removes follows and pending requests in both directions;
  - visibility rule 2 (5.1). This step completes `core/visibility`;
  - `relationship.blocking` on the Profile;
  - no notifications between blocked users, and the rest of 5.5 (search, like counts).
- **A10. Realtime: connection + notifications:**
  - `core/realtime`: handshake auth and user rooms;
  - `notification:new` and `notification:unread_count`;
  - socket integration tests.
- **A11. Realtime: feed + posts:**
  - `feed:new_post`;
  - `post:subscribe` and `post:unsubscribe` with visibility checks;
  - `post:like_count`;
  - socket integration tests.

  Realtime comes after privacy and blocking, so the subscription visibility checks are written once, against the final rules.

- **A12. Username + password change:** `PATCH /me/username`, and `PATCH /me/password`, which revokes every refresh token and signs the caller in with a new one.
- **A13. Deactivate + reactivate:** `POST /me/deactivate`, the `403 ACCOUNT_DEACTIVATED` login response, and `POST /auth/reactivate` (5.8).
- **A14. Mail + password reset:**
  - `core/mail` (nodemailer + Mailpit) and the capturing transport for tests;
  - forgot-password and reset-password (5.9);
  - password changes (A12) and reactivation (A13) now also delete outstanding reset tokens.

  Reset comes after A13 because a reset also reactivates a deactivated account.

- **A15. Email verification (5.10):**
  - a verification email on register;
  - verify (including a token issued for a `pendingEmail`) and resend;
  - the `requireVerified` gate on the gated routes.
- **A15b. Email change (5.10 item 6):** `PATCH /me/email` with pending addresses, the notice to the old address, and `DELETE /me/email/pending`.
- **A16. Rate limiting:** every limit in section 10.
- **A17. Hardening:** helmet, `Cache-Control: no-store` on the API, the socket message cap, closing sockets on password change and reset, and a security review (accepted risks in section 12).

**Milestone:** the API is feature-complete and all the API and socket tests in section 14 pass.

After the milestone:

- **A18. Storage drivers (section 9):** `core/storage` with the `local` driver, avatars moved onto it, and the `s3` driver with its config.
- **A19. Post images:** the `PostImage` model, multipart `POST /posts`, `images` in PostDTO, image-only posts, and images removed with their post.
- **A20. Edit post images:** `PATCH /posts/:id` removes, describes and adds images along with the text, and PostImageDTO carries `id`.
- **A21. Realtime: deletes:** `post:deleted` to the post's subscribers.

### Phase B: Web (`apps/web`)

Each Playwright flow (section 14) is written in the step that makes it possible, as noted below, rather than all at the end.

- **B1. Scaffold:**
  - Vite + React + Tailwind, with the Vite proxy;
  - the React plugins in the ESLint config;
  - router and providers;
  - `AppLayout` (sidebar / bottom tabs);
  - the basic `shared/ui` components (Icon, Button, Avatar, Spinner, Modal, Tabs);
  - the `notify` toast wrapper;
  - the Playwright config, against the dev servers and a seeded test DB (`DATABASE_URL_E2E`), with a smoke spec.
- **B2. Session:** `shared/api/client` (refresh-and-retry), `AuthContext`, and the login and register pages, with logout.
- **B3. Account recovery:** the reactivate, forgot-password and reset-password pages. E2E flows 6 and 7.
- **B4. Email verification:** the verify-email page and `VerifyEmailBanner`.
- **B5. Feed + composer:** `usePaginatedList` / `useInfiniteScroll`, `HomePage`, `Composer` (disabled while unverified) and `PostCard`. E2E flow 1.
- **B6. Thread view:** `ThreadPage`, with replies, tombstones and "unavailable" placeholders, `useResource` and the shared `InfiniteList`. Read-only.
- **B6b. Reply box:** the reply composer on the focused post (disabled while unverified, 5.10), with a published reply added to the replies. Needed before E2E flow 3 (B12).
- **B7. Profiles + follows:** `ProfilePage` with tabs, the private-view state, follow lists and `FollowButton`, with an E2E spec that follows and unfollows from a profile.
- **B7b. Blocking:** the block / unblock action on the profile. E2E flow 5.
- **B8. Search:** the search page.
- **B9. Likes:** optimistic like with rollback.
- **B10. Notifications:** the notifications page with its follow-requests tab, and the unread badge, with an E2E spec where a follow shows up as a new notification that opening the list marks read.
- **B11. Realtime: notifications:** `SocketContext`, `useSocketEvent`, and live notifications and unread badge.
- **B12. Realtime: feed + posts:** `usePostSubscription`, the new-posts banner, and live like counts. E2E flows 2 and 3.
- **B13. Settings: Profile:** display name, bio and avatar, with an E2E spec that edits the profile, finds it on the profile page, and uploads and removes an avatar.
- **B14. Settings: Account:** username, email (including a pending change) and password. The password change holds the `odin:refresh` Web Lock until its response has set the new cookie (section 8). E2E flow 8.
- **B15. Settings: Privacy:** the private toggle and blocked users. E2E flow 4.
- **B16. Settings: Deactivate:** the last section of the Account tab. E2E flow 6 through the UI.
- **B17. Settings: Appearance:** the System / Light / Dark theme, kept per device, with an E2E spec that picks Dark, keeps it through a reload and on the login page, and has System follow the device.
- **B18. View more:** every paged list loads its next page from a "View more" button instead of infinite scroll (section 11); `InfiniteList` becomes `PagedList` and `useInfiniteScroll` goes.

**Milestone:** the web tests and the whole Playwright suite (section 14, flows 1–8) pass.

- **B19. Post images:** images and alt text in the composer and the reply box, the image grid and viewer in `PostCard`, with an E2E spec that posts an image with alt text and finds it after a reload.
- **B20. Edit posts:** an Edit button on the viewer's own posts and replies, opening an editor in the card (web only: `PATCH /posts/:id` is from A3), with an E2E spec that edits a post in the feed and a reply in its thread and finds both after a reload.
- **B21. Delete posts:** a Delete button on the viewer's own posts and replies, with a confirm dialog (web only: `DELETE /posts/:id` is from A3), with an E2E spec that deletes a post from the feed, then a reply and the post it answers from their thread.
- **B22. Edit post images:** the post editor removes, describes and adds images, saved together with the text, with an E2E spec that does all three and finds the result after a reload.
- **B23. Realtime: deletes:** a post deleted elsewhere turns into a tombstone where it is shown, with an E2E spec in which bob has alice's post open as she deletes it.
