# LinkFree — Technical Architecture & Stack Reference

This document details every technology, storage binding, security mechanism, file, and development workflow used in **LinkFree**.

---

## 1. Core Stack

| Layer | Choice | Purpose |
| --- | --- | --- |
| **Runtime** | Cloudflare Workers (`workerd`) | Serverless edge compute running the HTTP router, auth, dashboard, and static publisher |
| **Web Framework** | Hono (`hono`) | Lightweight TypeScript router, cookie helpers, and JSX SSR (`hono/jsx`) |
| **Language** | TypeScript (`strict: true`) | End-to-end type safety with generated Wrangler binding types (`worker-configuration.d.ts`) |
| **Database** | Cloudflare D1 (SQLite) | Source of truth for `users` and `links` |
| **Static Page Cache** | Cloudflare Workers KV (`PAGES_KV`) | Stores pre-rendered static HTML per username (`page:<username>`) for fast public reads |
| **Local Dev Container** | Docker (`node:24-bookworm-slim`) + Docker Compose | Reproducible local development environment running `wrangler dev` |
| **Testing** | Vitest 4 (`vitest`) + `@cloudflare/vitest-plugin` | Runs tests inside the real Workers runtime with emulated D1 and KV |

---

## 2. How the Static Public Page Architecture Works

Unlike dynamic SSR apps that query the database on every visitor request, LinkFree separates **editing** from **serving**:

1. **Authoring & Draft State (D1):**
   - Logged-in users edit their profile (`display_name`, `bio`, `avatar_url`, `theme`) and manage links (`/api/profile`, `/api/links`, `/api/links/:id`, `/api/links/reorder`).
   - Changes are stored relationally in **Cloudflare D1**.
2. **Compile & Publish (`POST /api/publish`):**
   - `publishUserPage()` in `src/lib/staticPage.tsx` queries the user and their enabled links from D1, renders a complete, self-contained HTML5 document (`renderPublicPageHtml`) with inline CSS, and writes it to **Workers KV** under `page:<username>`.
   - It also updates `users.published_at` in D1.
3. **Public Reads (`GET /:username`):**
   - Validates the slug and checks `RESERVED_USERNAMES` (`src/lib/validation.ts`).
   - Reads the pre-rendered HTML directly from `PAGES_KV` (`src/routes/public.tsx`) with `Cache-Control: public, max-age=60, s-maxage=300` and `X-Content-Type-Options: nosniff`.
   - If KV has a cache miss for an active user in D1, it backfills KV once and serves the result.

---

## 3. Database Schema (`migrations/0001_init.sql`, `migrations/0002_google_auth.sql`)

- **`users`**: `id` (UUID), `username` (unique slug), `email` (unique), `password_hash`, `google_id` (unique nullable), `email_verified` (`0` | `1`), `display_name`, `bio`, `avatar_url`, `theme` (`stage` | `paper` | `sunset`), `is_active`, `published_at`, `created_at`, `updated_at`.
- **`links`**: `id` (UUID), `user_id` (FK → `users.id` ON DELETE CASCADE), `title`, `url`, `position` (integer sort order), `is_enabled` (`0` | `1`), `created_at`, `updated_at`.

---

## 4. Authentication & Security (`src/lib/crypto.ts`, `src/lib/auth.ts`, `src/lib/validation.ts`)

All cryptographic primitives use the standard **Web Crypto API** (`crypto.subtle`, `crypto.getRandomValues`, `crypto.randomUUID`):

- **Email/Password Registration & Login:** Users can sign up on `/signup` with a unique public username, display name, email, and password (8+ characters), or sign in on `/login`.
- **Login with Google (OAuth 2.0 + PKCE):** `/auth/google` uses cryptographic `state` + `S256` PKCE stored in a short-lived signed `HttpOnly` cookie (`linkfree_google_oauth`). `/auth/google/callback` verifies `email_verified === true`, signs in existing/matching users immediately, or sends new users to `/auth/google/username` to choose their public URL slug.
- **Password Hashing:** `PBKDF2` with `SHA-256`, `100,000` iterations, and a 16-byte random salt per user, verified with `crypto.subtle.timingSafeEqual`.
- **Stateless Signed Sessions:** Cookie `linkfree_session` stores a base64url JSON payload (`{ sub, exp }`, 7-day TTL) signed with **HMAC-SHA256** using `SESSION_SECRET` (stored in `.dev.vars` locally and Wrangler Secrets in production). Cookie flags: `HttpOnly`, `SameSite=Lax`, `Path=/`, and `Secure` on HTTPS requests.
- **Origin / CSRF Protection:** Mutating auth and `/api/*` endpoints verify `Origin` / `Referer` against the request origin via `verifySameOrigin()`.
- **Input & URL Sanitization:**
  - Usernames must be 3–32 chars (`[a-z0-9][a-z0-9_-]{1,30}[a-z0-9]`) and cannot match `RESERVED_USERNAMES` (`login`, `signup`, `dashboard`, `admin`, `api`, `health`, etc.).
  - Link URLs and optional avatar URLs are parsed with `new URL()` and restricted to `http:` and `https:` protocols (blocking `javascript:` and malformed URLs).
  - Hono JSX escapes rendered text automatically, and dashboard bootstrap JSON escapes `<` as `\u003c`.

---

## 5. Wrangler Configuration (`wrangler.jsonc`)

- **`compatibility_date`:** `2026-12-13` with `"compatibility_flags": ["nodejs_compat"]`.
- **Bindings:**
  - `DB` → D1 database (`links-free-db`, migrations in `migrations/`)
  - `PAGES_KV` → KV namespace
  - `APP_NAME` → non-secret environment variable (`"LinkFree"`)
  - `SESSION_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` → secrets configured in `.dev.vars` locally or via `npx wrangler secret put` in production
- **Observability:** Workers Logs (`head_sampling_rate: 1`) and Traces (`head_sampling_rate: 0.1`) enabled, paired with structured JSON error logging in `src/index.ts`.
- **Type Generation:** `npx wrangler types` (`npm run cf-typegen`) generates `worker-configuration.d.ts` so `Env` always matches `wrangler.jsonc`.

---

## 6. Docker Development Setup (`Dockerfile`, `docker-compose.yml`, `scripts/docker-dev.sh`)

- **Base Image:** `node:24-bookworm-slim` (Debian/glibc-based rather than Alpine/musl, because Cloudflare's `workerd` binary inside Wrangler requires `glibc`), with `ca-certificates` installed so `workerd` can load system TLS certificates.
- **Startup Script (`scripts/docker-dev.sh`):**
  1. Auto-creates `.dev.vars` with a random 64-char hex `SESSION_SECRET` if missing.
  2. Runs `npx wrangler types` to generate `worker-configuration.d.ts`.
  3. Applies local D1 migrations (`npx wrangler d1 migrations apply DB --local`).
  4. Starts `npx wrangler dev --ip 0.0.0.0 --port 8787`.
- **Persistence:** `docker-compose.yml` mounts `src/`, `migrations/`, `scripts/`, `test/`, and config files for live reload, and persists `.wrangler/` in the `wrangler_state` Docker volume so local D1 and KV data survive container restarts.

*(Note: Docker is used only for local development. Production deployments go directly to Cloudflare's edge via `wrangler deploy`.)*

---

## 7. Project File Map

```text
├── Dockerfile
├── docker-compose.yml
├── .dockerignore
├── .dev.vars.example
├── .gitignore
├── package.json
├── tsconfig.json
├── vitest.config.ts
├── wrangler.jsonc
├── technical.md
├── migrations/
│   ├── 0001_init.sql          # D1 schema (users, links)
│   └── 0002_google_auth.sql   # Adds google_id and email_verified to users
├── scripts/
│   └── docker-dev.sh          # Container entrypoint (secret, types, migrations, wrangler dev)
├── src/
│   ├── index.ts               # Hono app, session middleware, structured error handler, Worker export
│   ├── types.ts               # D1 row & Hono AppEnv types
│   ├── lib/
│   │   ├── auth.ts            # Signed session cookies, auth middleware, origin check
│   │   ├── crypto.ts          # PBKDF2 password hashing & HMAC-SHA256 session tokens
│   │   ├── db.ts              # Typed D1 queries
│   │   ├── staticPage.tsx     # Static HTML compiler & KV publisher
│   │   └── validation.ts      # Username, reserved slug, email, password, URL & theme validators
│   ├── routes/
│   │   ├── auth.tsx           # /login, /signup, /logout
│   │   ├── dashboard.tsx      # /dashboard & /api/* (profile, links CRUD, reorder, publish)
│   │   └── public.tsx         # /, /health, /:username (KV static HTML serving)
│   └── views/
│       ├── auth.tsx           # Login & signup JSX views
│       ├── dashboard.tsx      # Dashboard JSX view + interactive client script
│       ├── home.tsx           # Landing page JSX view
│       └── layout.tsx         # Shared HTML shell & base CSS
└── test/
    ├── apply-migrations.ts    # Applies D1 migrations in Vitest setup
    ├── tsconfig.json          # Test TypeScript config
    └── worker.test.ts         # Validation, crypto, and end-to-end Worker tests
```

---

## 8. Common Commands

### Using Docker (Local Dev)
```bash
# Start local dev server at http://localhost:8787
docker compose up --build

# Run typecheck & tests inside the container
docker compose exec app npm run typecheck
docker compose exec app npm test
```

### Without Docker (Local Host)
```bash
npm install
cp .dev.vars.example .dev.vars   # and set a random SESSION_SECRET
npm run cf-typegen
npm run db:migrate:local
npm run dev
```

### Deploying to Cloudflare
1. Authenticate Wrangler: `npx wrangler login`
2. Create remote D1 database & KV namespace:
   - `npx wrangler d1 create links-free-db`
   - `npx wrangler kv namespace create PAGES_KV`
3. Update `database_id` and KV `id` in `wrangler.jsonc`.
4. Apply remote migrations: `npm run db:migrate:remote`
5. Set production session secret: `npx wrangler secret put SESSION_SECRET`
6. Deploy: `npm run deploy`
