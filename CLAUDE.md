# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Odin is a text-first microblog (posts ≤280 chars, follows, threaded replies, likes, notifications, private accounts, blocking). **[SPEC.md](SPEC.md) is the source of truth** for behaviour, API shapes, error codes, data model and build order. Read the relevant section before implementing a feature, and update the spec in a `docs:` commit when a decision refines it.

Current state: Phase B (web) is in progress. Phase A is complete: build steps A1–A15 are done (scaffold, auth, posts/threads/feed, users/follows/avatars, notifications REST, likes, profile settings, private accounts + follow requests, blocking, realtime connection + notifications, realtime feed + posts, username + password change, deactivate + reactivate, mail + password reset, email verification), and so are A15b (email change), A16 (rate limiting) and A17 (hardening: helmet and a security review). In Phase B, B1 (scaffold), B2 (session), B3 (account recovery), B4 (email verification), B5 (feed + composer), B6 (thread view), B6b (reply box) and B7 (profiles + follows) are done; B7b (blocking) is next. Follow the order in SPEC.md §15, where each step is one feature. Comments that name a build step mark where later steps will plug in.

## Commands

Run from the repo root (npm workspaces: `@odin/api`, `@odin/web`, `@odin/shared`):

```sh
npm run dev            # API (tsx watch, :3000) + web (Vite, :5173) via concurrently; dev:api / dev:web run one
npm test               # all workspaces (Vitest)
npm run test:coverage  # enforces 80% lines/functions/branches/statements per workspace
npm run test:e2e       # Playwright (e2e/), own servers on :3100/:5174 and the odin_e2e DB
npm run typecheck
npm run lint           # eslint . (type-checked rules, one root config)
npm run format         # / format:check (Prettier)
npm run build
npm run db:migrate     # prisma migrate dev
npm run db:seed        # Faker seed
```

Single test file or test name (run inside the workspace):

```sh
cd apps/api && npx vitest run src/features/posts/posts.test.ts
cd apps/api && npx vitest run -t "returns 404 when"
```

After changing `prisma/schema.prisma`, run `npm run db:generate --workspace=@odin/api`. The client is generated into `apps/api/src/generated/prisma` (gitignored) and typecheck, lint and tests all need it.

Setup: copy `apps/api/.env.example` to `apps/api/.env`. The API tests need `DATABASE_URL_TEST`, a separate database, and the E2E suite needs `DATABASE_URL_E2E`, a third one (run `npx playwright install chromium` once).

## Architecture

### Workspaces and module resolution

- ESM throughout. The API and shared use `module: NodeNext`, so their relative imports **must** end in `.js`; `apps/web` and `e2e/` use `moduleResolution: Bundler` and extensionless imports. `verbatimModuleSyntax` plus the `consistent-type-imports` lint rule mean type-only imports use `import type`.
- `packages/shared` holds constants (limits, regexes, enums), hand-written request/response types and pure validators, grouped by feature (`src/posts.ts`, `src/users.ts`, …), re-exported from `src/index.ts`. The API's express-validator chains and the future web form checks are both built from these constants, so change limits there and not in the apps.
- The shared package exports a custom `@odin/source` condition that points at `src/index.ts`. `tsconfig.base.json` (`customConditions`), `tsx --conditions=@odin/source` (dev and seed) and a Vitest alias all use it, so the API consumes shared **source** with no build step. Only `npm run build` uses `dist/`.

### API layout (`apps/api/src`)

Organised by feature, not by layer. `app.ts` mounts each feature's router under `/api`; `server.ts` is the HTTP bootstrap. `app.ts` also runs `helmet()` (defaults) ahead of everything and sets `Cache-Control: no-store` on every `/api` response.

Each feature folder (`features/<name>/`) follows the same split:

- `<name>.routes.ts`: wiring only (rate limiters → validators → `validate` → controller)
- `<name>.validators.ts`: express-validator chains
- `<name>.controller.ts`: HTTP only; reads `matchedData(req)` (never `req.body`, so unknown fields are dropped), calls the service, sends the response
- `<name>.service.ts`: business logic, authorization, Prisma queries
- `<name>.mapper.ts`: Prisma row → DTO, only where needed
- `<name>.test.ts`: Supertest integration tests, co-located
- `index.ts`: the feature's public API

**Dependency rules are enforced by ESLint** (`no-restricted-imports` in [eslint.config.js](eslint.config.js)):

1. A feature imports another feature only through `../<other>/index.js`, never its internal files.
2. `core/` never imports from `features/`. Move shared code into `core/` instead.
3. Cross-feature side effects go in one direction (e.g. `likes` calls `notifications`, never the reverse).

`core/` holds the cross-cutting pieces:

- `config.ts`: validated env, frozen. It loads `apps/api/.env` itself; `NODE_ENV=test` switches `databaseUrl` to `DATABASE_URL_TEST`.
- `db.ts`: the Prisma client (pg adapter), the `Db` type (client or transaction client, so helpers can run inside `$transaction`), and `isUniqueViolation` / `isRecordNotFound`.
- `errors.ts`: `AppError`. Throw it from services; `middleware/errorHandler.ts` turns it into the `{ error: { code, message, details? } }` envelope.
- `passport.ts`, `accessToken.ts`, `middleware/requireAuth.ts`: Passport runs with `session: false`. Strategy failures must produce the JSON 401 envelope, never Passport's plain-text 401.
- `middleware/rateLimit.ts`: every limiter of spec §10 (express-rate-limit, one `MemoryStore` each), built by `createRateLimiter(scope, key)` from `config.rateLimits` (env `RATE_LIMIT_<SCOPE>=<n>/<window>`). A limit hit goes through `errorHandler` as `429 RATE_LIMITED`; the library sets `Retry-After`. The limiters live in core, so features import theirs from here, and `likesFollowsLimiter` is one instance shared by the likes and follows routes. A route's limiter goes after `requireAuth` / `requireVerified` (user keys need `req.user`) and before its validators, so it reads the raw body: key functions must treat `req.body` as untrusted. `globalLimiter` runs in `app.ts` on every `/api` request but `/health`, keyed by the Bearer token's user (`verifyAccessToken`, no DB) or the IP. IP keys go through `ipKeyGenerator`; `TRUST_PROXY` sets Express `trust proxy`.
- `middleware/requireVerified.ts`: the soft verification gate (spec 5.10), `403 EMAIL_NOT_VERIFIED`. It goes right after `requireAuth`, before the validators, and only on the routes the spec marks _(verified only)_: creating and editing posts, liking and following. Undoing actions, blocking, settings and reading stay open.
- `visibility.ts`: **the single definition of who can see whose content** (spec 5.1). Every service filters with `visibleUserWhere(viewerId)` or checks `canView`; never re-implement the rules inline. `visibleProfileWhere` is the wider rule for search, user lists and counts (followers, follow requests, `likeCount`, notification actors), which stay visible for private accounts. Both hide a blocked pair in either direction. `profilePageWhere` is the by-username lookup (profile page, block/unblock): it hides a user who blocks the viewer but keeps one the viewer blocks, so the page can offer to unblock. Selects that feed `canView` use `visibilitySelect(viewerId)`. `livePostWhere` (live posts by a visible author) is the rule for liking, replying, editing and post subscriptions.
- `userLookup.ts`: `usernameParam` and `findProfileUser` / `findContentUser` (404 for unknown or deactivated, 403 for a private account the viewer doesn't follow). It's in core so that `users`, `follows` and `likes` can all use it without a feature cycle (`users` → `follows` for auto-accepting requests on going public).
- `userDto.ts` / `postDto.ts`: `USER_SUMMARY_SELECT` / `postSelect(viewerId)` and their DTO mappers. The PostDTO mapping lives in core, not in `posts`, because features that `posts` calls (`notifications`) also return PostDTOs; keeping it in `posts` would create a feature cycle.
- `realtime/`: the socket.io server (`attachRealtime` in `server.ts`, `closeRealtime` on shutdown), the handshake auth (same token rules and `findActiveUser` lookup as `requireAuth`), `user:{id}` and `post:{id}` rooms (`rooms.ts`), the `post:subscribe` / `post:unsubscribe` handlers (`subscriptions.ts`, which join only `livePostWhere` posts, at most 100), and `emitToUser` / `isUserConnected` / `emitToPostSubscribers` (a payload built per subscribed user, since `likeCount` depends on the viewer). Publishers wrap their pushes in `publishSafely`, which logs instead of throwing. Emits are no-ops when nothing is attached, so REST-only tests need no socket server. Auth is checked only at the handshake, so every path that signs a user out everywhere (deactivation, password change, password reset) calls `disconnectUser` after commit. Messages are capped at 16 KB (`maxHttpBufferSize`).
- `mail/`: the nodemailer SMTP transport from config (Mailpit in dev), `sendMail` (adds `MAIL_FROM`), `sendMailSafely` (logs instead of throwing; callers `void` it after commit, so a response never waits on delivery), `appLink(pagePath, token)` for emailed links, and the text + HTML templates (`passwordResetEmail`, `passwordChangedEmail`, `emailVerificationEmail`, `formatDuration`). `setMailTransport` swaps the transport for tests.
- `pagination.ts`: opaque `(createdAt, id)` keyset cursors (`keysetWhere`, `keysetOrderBy`, `toPage`, `paginationValidators`). Every list endpoint returns `{ items, nextCursor }`. Tables without an `id` (e.g. `Follow`) pass another tiebreaker column.
- `db.ts` also has `escapeLikePattern`: Prisma's `startsWith`/`contains` don't escape `%` and `_`, so escape user input first.

`follows` and `users` are both mounted on `/users`, so their routes add `requireAuth` per route rather than with `router.use`. Avatars are stored as `avatars/{file}.webp` under `UPLOAD_DIR` and served publicly from `/uploads/avatars`.

`/me` (settings, avatar) lives in `features/users` as the `me.*` files. Don't add a whole-body `body()` check to a validator chain: express-validator then puts the entire raw body, unknown fields included, into `matchedData` under the `''` key. PATCH /me checks for "at least one field" in a middleware after `validate` (`requireUpdateField`).

`follows` also owns `/me/follow-requests` (`followRequestsRouter`, mounted ahead of `meRouter`). Accepting a request turns its `FOLLOW_REQUEST` notification into a `FOLLOW` in place (`retypeNotifications`).

`auth` owns `/me/password` (`passwordRouter`, ahead of `meRouter`), because a password change revokes every refresh token and sets a new refresh cookie. It exports `assertCurrentPassword`, `revokeAllRefreshTokens` and the `currentPasswordField` / `usernameField` chains for `users`, whose `POST /me/deactivate` revokes every refresh token and then calls `disconnectUser` from `core/realtime`. `POST /auth/reactivate` answers a wrong email, a wrong password and an active account with the same generic 401. A wrong current password is a `400` on `currentPassword`, never a `401`, since the client treats a 401 as an expired session.

Password reset (`POST /auth/forgot-password`, `POST /auth/reset-password`) is in `auth/passwordReset.ts`, with token storage in `resetTokens.ts`. Email verification follows the same split: `auth/emailVerification.ts` (verify, resend, `sendVerificationEmail`) and `verificationTokens.ts`. Register issues a token in its transaction and mails the link after commit. `POST /auth/verify-email` needs no auth. Each `updateMany` matches on the token's address (`email`, else `pendingEmail`, which swaps it in and deletes reset tokens), so a superseded token changes nothing. `auth` owns `/me/email` (`emailRouter`, ahead of `meRouter`, with no `requireVerified`): resend `POST /verification`, and the email change `PATCH /` and `DELETE /pending` in `auth/emailChange.ts`. An unverified address is replaced directly; a verified one gets a `pendingEmail`, and the old address is sent a notice (`emailChangeRequestedEmail`). Clearing a pending address deletes only tokens for an address other than `email`, so an unverified user's own link survives. Every path that sets a password (settings, reactivation, reset) deletes the user's reset tokens in its transaction (`deleteResetTokens`). A reset changes `passwordHash`, so a concurrent reactivation, whose `updateMany` matches the old hash, loses.

`blocks` is mounted on `/users` (block/unblock) and owns `/me/blocks` (`myBlocksRouter`, ahead of `meRouter`). Blocking calls `removeFollowsBetween` from `follows`, in the same transaction.

`likes` is mounted on both `/posts` (like/unlike, ahead of `postsRouter`, whose `router.use(requireAuth)` would otherwise run first) and `/users` (the Likes tab).

`notifications` exports `createNotification(db, event)` (returns null for self-actions and blocked pairs) and `removeNotifications(db, match)` from its `index.ts`. Callers pass their `$transaction` client so the notification commits with its source action, and only create one when the action actually inserted a row, so idempotent repeats never duplicate it. Callers return what `createNotification` gave out of the transaction and pass it to `publishNotifications` **after** commit, which pushes `notification:new` and `notification:unread_count` (logging, never throwing, on failure).

Posts use soft delete. A deleted post with replies is a tombstone (`deleted: true`, empty content) and appears only in thread views. Invisible posts inside a thread become "unavailable" placeholders. The queries for this are in `posts.queries.ts` and `posts.thread.ts`.

### Web layout (`apps/web/src`)

Vite 8 + React 19 + React Router 8 (data mode: `createBrowserRouter` in `app/router.ts`, routes in `app/routes.tsx`) + Tailwind 4 (`@tailwindcss/vite`; `dark:` follows `prefers-color-scheme`). `vite.config.ts` is also the Vitest config (jsdom, `src/test/setup.ts`). It resolves `@odin/shared` through the `@odin/source` condition like the API, and proxies `/api`, `/uploads` and `/socket.io` to `API_PROXY_TARGET` (default `http://localhost:3000`). `tsconfig.json` only references `tsconfig.app.json` (src, DOM types) and `tsconfig.node.json` (vite.config.ts); `typecheck` is `tsc -b`.

- `app/`: `App`, `Providers` (`AuthProvider` around the router and the `Toaster`), the route table, `AppLayout` and `navItems(username)`. Pages not built yet render `PlaceholderPage`; each later step swaps in its feature's page. Routes: `PublicOnlyRoute` → `AuthLayout` → the auth pages, and `RequireAuth` → `AppLayout` → everything else.
- `AppLayout` has one `<nav aria-label="Main">` that is a bottom tab bar below `md` and a sidebar from `md` (labels from `lg`), ending in an account block with `LogoutButton`. Below `md` a `<header>` top bar holds Log out. Plus a skip link and `<main id="main">`.
- `shared/api/` (barrel `index.ts`): `session.ts` (the in-memory session store: `getSession` / `setSession` / `subscribe`; call `setSession` whenever the API returns a new `AuthResponse`), `client.ts` (`api.get/post/patch/put/delete`, paths without the `/api` prefix; on a 401 it retries once after the single-flight `refreshSession()`; pass `retryOnUnauthorized: false` for endpoints whose 401 means bad credentials) and `errors.ts` (`ApiError`, `NetworkError`, `fieldErrors`). Never refresh outside `refreshSession`: rotation revokes a token presented twice.
- `shared/hooks/useForm`: form state for text fields (client `validate`, server `VALIDATION_ERROR`/`CONFLICT` details onto fields, `formErrorFor` for an inline form error, else a toast). Spread `fieldProps(name)` onto a `TextField`.
- `shared/hooks/usePaginatedList(fetchPage)`: cursor paging for any `{ items, nextCursor }` endpoint. `fetchPage(cursor, signal)` must be stable (module-level). It returns `items`, `status` (`loading | ready | error`, the first page), `error` (the first page's, to tell a 403 or 404 apart), `isLoadingMore`, `hasLoadMoreFailed`, `hasMore`, `loadMore`, `retry` (whichever page failed) and `prepend` (moves an existing copy to the top). Requests are aborted on unmount and items are unique by id. `useInfiniteScroll(onReachEnd, { isEnabled })` returns a ref callback for a sentinel after the list; turn it off while loading, after a failed page and when there's no more, and re-enabling re-checks a sentinel still in view. `shared/ui/InfiniteList` renders a `usePaginatedList` result as a labelled region (items via `renderItem`, first-page spinner or error with Try again, `empty`, the sentinel, the more-loading spinner and load-more error); use it for every paged list.
- `shared/hooks/useResource(fetch)`: one resource fetched on mount (`fetch(signal)` must be stable). It returns `status`, `data`, `error` (to tell a 404 apart) and `retry`, and aborts on unmount. There is no reset: key the component by the resource id instead (`ThreadPage` renders `<Thread key={id} />`).
- `features/auth/`: `AuthContext.ts` (context + types), `AuthProvider.tsx` (mirrors the session store, boots with a refresh; `refreshCurrentUser` refetches `GET /me` into the session, keeping the token), `useAuth.ts` (`useAuth`, and `useCurrentUser` for components behind `RequireAuth`), `api.ts`, `redirect.ts` (defensive readers for router state: `redirectTarget`, `fromState`, `prefilledEmail`), `components/` (guards, `AuthLayout`, `AuthLink` which keeps `state.from`, `FormError`, `LogoutButton`, `RecoveryHeading`, `ResendVerificationButton`, `VerifyEmailBanner`, which `AppLayout` renders above the page) and `pages/` (login, register, reactivate, forgot-password, reset-password, verify-email). A login answered with `ACCOUNT_DEACTIVATED` navigates to `/reactivate` with `from` and the email (never the password) in state. `reactivate` is on the context, since it signs in; forgot and reset call `api.ts` directly. Emailed-link pages read the token with `useLinkToken`, which keeps it in state and strips it from the URL with a `replace` navigation. `/verify-email` is a top-level route outside both guards (in `AuthLayout`); `useVerifyEmail` waits for the session to settle and spends the single-use token once per attempt (a ref guard, for StrictMode). Components, hooks and the context live in separate files for React fast refresh.
- `shared/ui/` (barrel `index.ts`): `TextField` (label, error or hint as `aria-describedby`), `Icon` (Lucide at 20px / stroke 1.5; decorative unless given a `label`), `Button`, `Avatar` (initials fallback), `Spinner`, `EmptyState` (an `h2` title and a sentence), `Modal` (native `<dialog>`; `isOpen` drives `showModal()`, `onClose` on Escape, backdrop and the close button; jsdom lacks `showModal`, so `test/setup.ts` stubs it), `Tabs` (controlled, WAI-ARIA keyboard pattern), `PageHeader` (Back, which goes to the previous in-app page or `/`, plus the `h1` and an optional subtitle), `UserListItem` (a `UserSummary` as one link to its profile; use it for every user list), `notify` (`success`, `error`, `fromApiError`) and `Toaster` (sonner, top-center, `theme="system"`). Features call `notify`, never `sonner`.
- `shared/api/` also has `withCursor(path, cursor)` for list endpoints and `isApiStatus(error, ...statuses)`.
- `shared/utils/`: `classNames`, `getInitials`, `splitLinks` (http(s) URLs only, trailing punctuation and an unbalanced `)` left out), `formatPostTime` / `formatFullTime` (`now`, `5m`, `3h`, `Mar 3`, `Mar 3, 2025`; `en-US`) and `formatJoinDate` ("Joined March 2025").
- `features/posts/`: `PostCard` (author linked to `/:username`, time to `/post/:id`, "edited · {time}", content through `PostContent`, which renders plain text with `splitLinks`, and read-only reply and like counts until B9) and `Composer` (`onPosted(post)`; with `replyTo: { id, username }` it is the reply box, sending `parentId`; trimmed code-point counter, Post disabled while `validatePostContent` fails, the whole composer disabled with a hint while unverified, a server `content` error inline, anything else a toast). `PostCard` renders a deleted post as a tombstone ("This post was deleted", a "View thread" link) and takes `isFocused` (the thread's current post: `aria-current`, full time, no self-link). `ThreadPostCard` takes a `ThreadPost`: a placeholder for an `UnavailablePost`, else a `PostCard`. `pages/ThreadPage` (`/post/:id`): a `PageHeader` titled Post, the `Earlier in this thread` list, the focused post (scrolled into view below ancestors), the reply box (a `Composer` with `replyTo`, not on a tombstone; a reply is prepended to the list and counted on the focused post locally) and the `Replies` `InfiniteList`; 404/400 is "Post not found".
- `features/follows/`: `api.ts` (`followUser`, `unfollowUser`), `followState.ts` (pure: `FollowStatus` `none | requested | following`, `followStatusOf(relationship)`, `withFollowStatus`, which moves the follower count only on entering or leaving `following`, and `toggledFollowStatus`), `useFollow(target)` (optimistic, then the server's `state`; rolls back with `notify.fromApiError`; ignores clicks while in flight) and the presentational `FollowButton`.
- `features/profile/`: `api.ts` (the profile, its tabs and `fetchFollowList`; replies get an `id` from their post so a list can key them), `ProfilePage` (`/:username`, keyed by username; `useFollow` lives in `ProfileView`, so the button, the follower count and the content gate share one state), `ProfileHeader`, `ProfileTabs` (one component per tab, so switching mounts a fresh list) and `FollowListPage` (`kind: 'followers' | 'following'`). The routes sit below the fixed paths.
- `features/feed/`: `HomePage` (`h1` Home, the `Composer`, then the `Feed` `InfiniteList` of `PostCard`s). A published post is prepended to the list.
- `test/renderRoute.tsx` renders the real route table in a memory router inside `Providers`; pass `{ signedInAs: user }` to boot signed in, or `{ isStrict: true }` to render in `StrictMode`. The session bootstrap is async, so start with `findBy…`; to start with a settled session (no boot refresh), call `setSession` before rendering.
- Web tests fake the API with MSW 3 (`test/server.ts`: `server`, `apiError(status, code, message, { details, headers })`, `mockSignedIn(session)`; add per-test handlers with `server.use(http.post('/api/…', …))`). `setup.ts` runs it with `onUnhandledFrame: 'error'` (MSW 3's name for `onUnhandledRequest`) and resets the handlers, the session store and the client's in-flight refresh after each test. `GET /api/feed` answers an empty page by default, since every signed-in test lands on Home. `test/fixtures.ts` has `aCurrentUser`, `anAuthResponse`, `aUserSummary`, `aPost` (give each post in a list its own `id`), `aTombstone`, `anUnavailablePost`, `aProfile` (Bob as Alice sees him: public, no relationship; `relationship` overrides merge) and `aUserReply`. MSW gives the most recently added handler priority, so add a one-off failure (`{ once: true }`) after the handlers it should override. jsdom has no IntersectionObserver: `setup.ts` installs the fake in `test/intersectionObserver.ts`, and `intersectAll()` scrolls every observed sentinel into view. It also stubs `scrollIntoView`, which jsdom lacks.
- `@/` is `src/`. ESLint enforces the spec §3 rules for web: another feature only as `@/features/<name>` (its index), relative imports never leave a feature (`../` from a feature's root files, `../../` from its subfolders), and `shared/` never imports `features/` or `app/`.

### E2E (`e2e/`)

`e2e/playwright.config.ts` starts its own API (`:3100`, `DATABASE_URL=$DATABASE_URL_E2E`, `APP_URL` on `:5174`) and Vite (`:5174`, `API_PROXY_TARGET` on `:3100`), so a running `npm run dev` is never touched. `global-setup.ts` runs `prisma migrate deploy` and the seed against the E2E database on every run (top-level `webServer`s start before global setup, which is fine because the API queries nothing at startup). A third `webServer` runs its own Mailpit (`127.0.0.1`, SMTP `:1126`, REST `:8126`; the API gets `SMTP_HOST`/`SMTP_PORT` to match). `env.ts` reads only `DATABASE_URL_E2E` from `apps/api/.env` (or the environment) and holds the ports and the seed password. `mailpit.ts` has `latestLinkTo(request, { to, subject, path })`, which polls Mailpit for the newest matching email and returns its app link. `accounts.ts` has `uniqueUsername` and `registerAccount(request)` (a fresh account through the API, for flows that change a password; registration is limited to 5 an hour per IP, so keep these few). One worker, since flows share the seeded database. Each flow of spec §14 is added in the step that makes it possible. `session.spec.ts` covers login, a reload keeping the session, logout and register; `recovery.spec.ts` covers flows 6 and 7; `feed.spec.ts` covers flow 1; `profile.spec.ts` has carol follow alice from her profile, find herself in the follower list and unfollow (the seed never links the fixed accounts, and the spec restores that); `thread.spec.ts` has carol publish a post, reply to it from its thread and find the reply after a reload; new users get a unique `e2e_…` username, since the database is only reseeded per run. Use `getByLabel(…, { exact: true })`: "Username" also matches the login page's "Email or username".

### Tests

- API tests hit a real Postgres test DB. `test/global-setup.ts` runs `prisma migrate deploy` against `DATABASE_URL_TEST` once per run; `test/setup.ts` truncates every table and empties every rate limiter (`resetRateLimits`) before **each** test. Tests run with the real limits, so one test may send at most one limit's worth of requests to a route. `fileParallelism: false` is required because all files share one DB.
- Tests point `UPLOAD_DIR` at a temp folder (`test/paths.ts`), which `global-setup.ts` empties once per run.
- Helpers live in `apps/api/test/`: `factories.ts` (Faker defaults, low bcrypt cost, password `TEST_PASSWORD`; users are verified unless a test passes `emailVerifiedAt: null`; `createResetToken` / `createVerificationToken` insert token rows whose raw value is unknown, so a usable link must come through the API), `auth.ts` (`authHeader(user)` for a Bearer header), `rateLimit.ts` (`exhaust(n, send)`, `expectRateLimited(res)`; read limits from `config.rateLimits`, never hard-code them), `mail.ts` (`setup.ts` installs its capturing transport before every test; `sentMail()` returns what was sent, `resetTokenFrom(mail)` / `verificationTokenFrom(mail)` the token in a reset or verification link) and `socket.ts` (`startTestServer`, `connectAs`, `nextEvent`, `collectEvents`; `subscribe`/`unsubscribe`, which resolve with the ack; pass `testServer.server` to supertest so REST calls share the socket.io server). To assert an event was _not_ sent, trigger a later event that must arrive and check what was collected before it, rather than sleeping. Tests override the fields they assert on, and each test file seeds Faker.
- Unit tests (`*.test.ts`) sit next to the module they cover in `core/` and `packages/shared`.
- Web tests (`*.test.tsx`, React Testing Library + user-event + jest-dom) sit next to the component; query by role and accessible name.

## Git

Commit format is `<type>(<scope>): <description>`, where scope is the workspace changed (`api`, `web`, `shared`). Leave out the scope for repo-wide changes such as `docs:` for SPEC.md or `chore:` for tooling. Write the optional body as bullet points. Don't commit until the user has reviewed the change. More rules are in `.claude/rules/`.

## Local environment notes

- The local machine runs Node 26 and PostgreSQL 18, but the code targets Node ≥22.12 (`@types/node` is pinned to ^22).
- Keep `prisma` and `@prisma/client` on ^7.10, because npm `latest` points at an 8.x pre-release. TypeScript stays at ~6.0 because typescript-eslint 8 doesn't support newer versions.
- Prisma 7 refuses destructive commands (`migrate reset`, etc.) from AI agents without the user's explicit consent. Ask first.
