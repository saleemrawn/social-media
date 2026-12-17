# Odin

A social media microblog for short posts, threaded replies, likes and follows, with private accounts, blocking and live updates. Built with an Express REST API, socket.io and PostgreSQL, alongside a React frontend.

[SPEC.md](SPEC.md) describes the behaviour, API and data model in full.

## Getting started

### Prerequisites

- Node.js 22.22.2 or later (24.15 or later if you use Node 24)
- PostgreSQL, with a user that can create databases
- [Mailpit](https://mailpit.axllent.org), a local inbox for the emails the app sends. It's for development and testing only, and you can skip it if you only use the sample accounts.

### 1. Install dependencies

```sh
git clone https://github.com/saleemrawn/social-media.git
cd social-media
npm install
```

### 2. Configure the API

```sh
cp apps/api/.env.example apps/api/.env
```

In `apps/api/.env`, set:

- `DATABASE_URL`: the development database
- `DATABASE_URL_TEST` and `DATABASE_URL_E2E`: two more databases, needed only to run the tests
- `JWT_ACCESS_SECRET`: a random string of at least 32 characters, such as the output of `openssl rand -base64 48`

The other defaults work for local development. Uploaded images are stored in `apps/api/uploads`. To use an S3-compatible bucket instead, set `STORAGE_DRIVER=s3`, `STORAGE_PUBLIC_URL` and the `S3_*` values shown in the file.

In production, set the `SMTP_*` values and `MAIL_FROM` to a real email provider, and `APP_URL` to the site's address.

The web app needs no configuration, because its dev server forwards API requests to `http://localhost:3000`. If you change `PORT`, set `API_PROXY_TARGET` to the new address when you start the web app.

### 3. Set up the database

Run these from the repo root:

```sh
npm run db:generate -w @odin/api
npm run db:migrate
```

To fill the database with sample data:

```sh
npm run db:seed
```

This empties every table first. Log in as `alice`, `bob` or `carol`. Every seeded user has the password `Odin-dev-2026!`.

### 4. Run the app

Start Mailpit in one terminal, if you're using it:

```sh
mailpit
```

Start the API and the web app in another:

```sh
npm run dev
```

Open http://localhost:5173. New accounts must verify their email address before they can post, like or follow. The verification email arrives in Mailpit at http://localhost:8025.

To run the API and the web app separately, use `npm run dev:api` and `npm run dev:web`.

## Testing

```sh
npm test
npm run test:coverage
```

The API tests run against the database in `DATABASE_URL_TEST` and empty every table before each test. Don't point it at data you want to keep.

The end-to-end tests use Playwright. Install its browser once, then run them:

```sh
npx playwright install chromium
npm run test:e2e
```

They need Mailpit installed, and start their own copy of it, the API and the web app on separate ports, so you can leave `npm run dev` running. Each run empties and re-seeds the database in `DATABASE_URL_E2E`.

## Build

To lint, type-check and build:

```sh
npm run lint
npm run typecheck
npm run build
```
