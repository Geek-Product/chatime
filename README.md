# Chat Time

A Slack-style team discussion app. Workspaces contain channels and 1:1 direct messages; messages
support threads, reactions, mentions, attachments, and Markdown. Everything is delivered in realtime,
with unread badges and browser (Web Push) notifications.

## Stack

| Layer | Technologies |
| --- | --- |
| **Backend** | Node.js, Fastify 5, TypeScript, Zod (validation), Drizzle ORM |
| **Database** | PostgreSQL (schema in `server/src/db/schema.ts`, SQL in `server/scripts/schema.sql`) |
| **Realtime** | `@fastify/websocket` hub (presence, fan-out, 30 s heartbeat) |
| **Auth** | JWT access tokens (`jose`) + rotating refresh tokens in an HttpOnly cookie, Argon2 password hashes |
| **Files** | `@fastify/multipart` uploads to disk, permission-checked downloads |
| **Push** | `web-push` with VAPID keys + a service worker |
| **Frontend** | React 19, Vite, TypeScript, Tailwind CSS v4 |
| **PWA** | Manifest + icons in `pwa/`, a hand-written service worker (app shell + offline API cache), and an install-prompt helper |
| **Client data** | TanStack Query, React Router 7, sonner (toasts), lucide-react (icons) |
| **Tooling** | npm workspaces, `tsx` (dev runner), `concurrently` |

Requires: **Node.js 24.22.2+** (LTS), **PostgreSQL 14+** (running separately — see [Database](#database)).

## Quick start

```bash
cp .env.example .env     # then point DATABASE_URL at your local Postgres
npm install
npm run db:push
npm run gen:vapid        # writes VAPID keys into .env (needed for desktop notifications)
npm run dev              # API on :4000 + Vite on :5173
```

In a second terminal, once Postgres is up (the exported `DATABASE_URL` is the one from `.env`):

```bash
set -a; . ./.env; set +a
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f server/scripts/schema.sql   # create tables (see Database)
npm run db:seed          # demo users, workspace "Acme", channels
```

Open http://localhost:5173 and sign in as `andi@example.com` or `budi@example.com` (password
`password123`; `sari@example.com` works too, seeded as a regular member). The demo accounts are
Indonesian (Andi — PM, Budi — Backend, Sari — Fullstack); rerunning `npm run db:seed` refreshes their
names and titles and renames the old `alice`/`bob`/`carol` demo accounts in place.

## Project layout

```
team-chat/
├── package.json              # npm workspaces (server, web) + top-level scripts
├── .env.example              # all configuration, documented
│
├── pwa/                      # installable-app assets shared by the web build
│   ├── manifest.webmanifest
│   ├── sw.js                 # app shell/offline cache + Web Push
│   ├── install.ts            # beforeinstallprompt store used by the Install button
│   ├── generate-icons.py     # regenerates the Geekgarden PNG icons, favicon and login logo (Pillow)
│   ├── geekgarden-logo.png   # source logo for the icon/favicon pipeline
│   └── icons/                # Geekgarden PNG app icons (192/512, maskable, apple-touch, favicon-32)
│
├── server/                   # Fastify API + WebSocket
│   ├── env.ts                # Zod-validated process.env (loaded from ../.env)
│   ├── drizzle.config.ts
│   ├── scripts/
│   │   ├── seed.ts           # demo data
│   │   └── gen-vapid.ts      # writes VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY to .env
│   ├── src/
│   │   ├── index.ts          # entrypoint, graceful shutdown
│   │   ├── app.ts            # plugins, error handler, route registration, SPA serving
│   │   ├── db/
│   │   │   ├── schema.ts     # tables, enums, relations (single source of truth)
│   │   │   └── index.ts      # postgres client + Drizzle instance
│   │   ├── lib/              # domain logic shared by routes
│   │   │   ├── auth.ts       # JWT issue/verify, Argon2 hashing
│   │   │   ├── access.ts     # workspace/channel membership checks
│   │   │   ├── access-status.ts
│   │   │   ├── chat.ts       # channel message history/listing
│   │   │   ├── conversations.ts
│   │   │   ├── messages.ts   # create/edit/delete, mentions, broadcasting
│   │   │   ├── targets.ts    # resolve a message to its channel/DM audience
│   │   │   ├── hub.ts        # WebSocket registry, presence, fan-out
│   │   │   ├── unread.ts     # unread counts and last-read tracking
│   │   │   ├── attachments.ts
│   │   │   ├── push.ts       # Web Push delivery
│   │   │   ├── webhooks.ts   # bot users, token URLs, payload → Markdown rendering
│   │   │   └── errors.ts     # HttpError
│   │   ├── routes/           # HTTP endpoints + /ws, all mounted under /api
│   │   │   ├── auth.ts          channels.ts   conversations.ts  messages.ts
│   │   │   ├── notifications.ts push.ts       attachments.ts    workspaces.ts
│   │   │   ├── access.ts        ws.ts         webhooks.ts       calendar.ts
│   │   └── types.d.ts        # Fastify decorators
│   └── uploads/              # attachment storage (gitignored; path = UPLOAD_DIR)
│
└── web/                      # React single-page app
    ├── vite.config.ts        # dev server :5173, proxies /api → :4000, serves/copies pwa/
    ├── public/               # favicon.ico, geekgarden-logo.png, gifs and stickers
    └── src/
        ├── main.tsx          # providers: Query, Auth, Router, Theme, Profile
        ├── App.tsx           # routes: /login, /welcome, /w/:wsId/(c|d)/:id, /mentions, /calendar
        ├── pages/
        │   ├── ChatLayout.tsx       # main app shell
        │   ├── LoginPage.tsx        # "Chat Time" sign in / sign up over an animated space scene with the Geekgarden logo (no demo credentials shown)
        │   ├── AccessPendingPage.tsx# waiting-for-approval screen
        │   ├── MentionsView.tsx
        │   └── CalendarView.tsx     # team out-of-office calendar
        ├── components/       # Sidebar, MessageList/Item/Text, Composer, ThreadPanel,
        │                     # SettingsModal, MemberPicker, SignupsDialog, …
        └── lib/
            ├── api.ts        # fetch wrapper, token refresh, typed helpers
            ├── socket.ts     # WebSocket client (API origin in dev, same origin in prod)
            ├── useRealtime.tsx + usePresence / useAccessSocket
            ├── auth-context.tsx, profile.tsx, theme.tsx, profile-settings.ts
            ├── offline.ts   # persisted query cache + cached-account fallback
            ├── push.ts, sound.ts, presence.ts
            ├── types.ts      # shared client-side types
            └── useDismiss.ts
```

## Scripts

Run from the repository root.

| Script | What it does |
| --- | --- |
| `npm run dev` | API (`tsx watch`) + Vite, side by side |
| `npm run dev:api` / `dev:web` | Run just one of them |
| `npm run db:push` | Generate/apply local database schema via Drizzle Kit |
| `npm run db:seed` | Create demo users, workspace "Acme", channels |
| `npm run gen:vapid` | Generate Web Push keys into `.env` |
| `npm run typecheck` | TypeScript check for web and server |
| `npm run build` | Build the web app to `web/dist` (including the PWA manifest, icons and service worker) |
| `npm start` | Serve API + built web app from a single process |

## Configuration

All settings live in the root `.env` (see `.env.example`); the server validates them with Zod at boot.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4000` | API port |
| `CLIENT_ORIGIN` | `http://localhost:5173` | CORS origin allowed in development |
| `APP_URL` | `http://localhost:5173` | Base URL used in push notification deep links |
| `NODE_ENV` | `development` | In `production`, the API also serves `web/dist` |
| `DATABASE_URL` | `postgres://postgres:postgres@localhost:5433/team_chat` | Postgres connection |
| `UPLOAD_DIR` | `server/uploads` | Attachment storage directory |
| `UPLOAD_MAX_MB` | `25` | Max size per uploaded file (1–100) |
| `JWT_SECRET` | dev placeholder | Access-token signing key (min. 16 chars) |
| `ACCESS_TOKEN_TTL` | `15m` | Access-token lifetime |
| `REFRESH_TOKEN_TTL_DAYS` | `30` | Refresh-token lifetime |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | — | Web Push credentials |

The dev client talks to the API through Vite's `/api` proxy — including the WebSocket upgrade — so
`npm run dev` works unchanged on `localhost`, a LAN IP for phone testing, or an HTTPS tunnel. In
production everything shares one origin.

## Database

Postgres is **not** started by `npm run dev` — it is an independent service, and it is not part of
the app's `docker-compose.yml` either. The app only needs a connection string; any Postgres (system
package, managed cloud instance, container) works.

### Postgres on this server (`/srv/db-chatime`)

```bash
cd /srv/db-chatime
docker compose up -d          # postgres:17, host port 5434
docker compose logs -f postgres
```

Layout: `docker-compose.yml`, `.env` (`POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB`),
`config/postgresql.conf` (`listen_addresses = '*'`), `config/pg_hba.conf` (`local … trust` +
`host … scram-sha-256`) and `data/` (bind mount owned by uid 999). The container runs with
`security_opt: label=disable` because Fedora's SELinux does not allow relabeling `/srv`.

The app connects over the server's LAN IP, `postgres://teamchat:<password>@192.168.2.112:5434/team_chat`,
set as `CHATIME_DATABASE_URL` in `.env` (and applied by the root `docker-compose.yml`). The same URL
works from the host for `npm run dev`, Drizzle and `psql`, because Postgres listens on all interfaces
on host port 5434. If the server's IP changes, update `DATABASE_URL` and `CHATIME_DATABASE_URL`.

- Schema changes: edit `server/src/db/schema.ts`, then run `npm run db:push` against your local database.
- The server sets `search_path` to `chatime,public` and the SQL creates its objects in a `chatime`
  schema, so the DB role only needs `CREATE` on the database (an owned database no longer grants
  `CREATE` on `public` in Postgres 15+). Create the schema once: `CREATE SCHEMA chatime;`.
- Drizzle Kit reads `DATABASE_URL` from the root `.env` (see `server/drizzle.config.ts`).
- Demo data is idempotent — `db:seed` can be re-run safely.

### Helper scripts on this machine

The bundled `psql` cannot load here (`libldap.so.2` is missing) and Docker isn't available, so these
wrappers in `~/.local/bin` use the app's own Node Postgres driver or the bundled `pg_dump`:

```bash
team-chat-db -c 'select count(*) from messages'   # run a query
team-chat-db -f path/to/queries.sql               # run a SQL file
team-chat-dump                                    # backup -> ./team-chat-backup.sql
team-chat-dump /path/to/backup.sql                # backup to a specific file
team-chat-pgctl status                            # manage the local throwaway cluster
```

`team-chat-db` regenerates `~/.pgpass` (mode 600) from `DATABASE_URL` on every run. Because
`~/.pgpass` is keyed by host/port/database, connecting to a *different* database needs `PGPASSWORD`
or its own `.pgpass` line.

Restore to a **new** database using any working `psql` (the bundled client can't run here):

```bash
PGPASSWORD=… psql -h 127.0.0.1 -p 5432 -U postgres -d new_db -f team-chat-backup.sql
```

## API overview

All HTTP routes are prefixed with `/api`. Requests need a `Bearer` access token unless noted.
Errors are `{ "error": { "code": "…", "message": "…" } }`.
`GET /api/health` returns `{ ok: true }` and needs no auth.

| Area | Endpoints |
| --- | --- |
| **Auth** | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`¹, `POST /auth/logout`¹, `GET /auth/me`, `PATCH /auth/me`, `POST /auth/password` |
| **Access** | `GET /access/me`, `GET /access/workspaces`, `GET /workspaces/:id/access-requests`, `POST /workspaces/:id/access-requests/:userId/approve`, `…/decline` |
| **Workspaces** | `GET /workspaces`, `POST /workspaces`, `PATCH /workspaces/:id`, `GET /workspaces/:id/members`, `GET /workspaces/:id/members/:userId` |
| **Calendar** | `GET/POST /workspaces/:id/absences`, `DELETE /workspaces/:id/absences/:absenceId` |
| **Channels** | `GET/POST /workspaces/:id/channels`, `PATCH /channels/:id`, `POST /channels/:id/join`, `GET/POST /channels/:id/members`, `DELETE /channels/:id/members/:userId`, `GET /channels/:id/members`, `POST /channels/:id/read`, `GET /channels/:id/messages`, `GET /channels/:id/history` |
| **DMs** | `GET/POST /workspaces/:id/conversations`, `POST /dms/:id/read`, `GET /dms/:id/messages`, `GET /dms/:id/history` |
| **Messages** | `POST /messages`, `PATCH /messages/:id`, `DELETE /messages/:id`, `GET /messages/:id`, `GET /messages/:id/replies`, `GET /messages/:id/location`, `POST /messages/:id/reactions` |
| **Notifications** | `GET /notifications/mentions`, `POST /notifications/read`, `DELETE /notifications/mentions/:messageId`, `GET /unread` |
| **Push** | `GET /push/key`, `POST /push/subscribe`, `DELETE /push/subscribe` |
| **Attachments** | `GET /attachments/limits`, `POST /attachments`, `GET /attachments/:id`, `DELETE /attachments/:id` |
| **Webhooks** | `POST /webhooks/:id/:token`², `GET/POST /workspaces/:id/webhooks`, `PATCH /webhooks/:id`, `POST /webhooks/:id/rotate`, `DELETE /webhooks/:id` |
| **Realtime** | `GET /ws?token=…` (WebSocket) |

¹ Uses the refresh-token cookie instead of the `Authorization` header.
² Public, called by external platforms; authenticated by the secret in the URL. Managing webhooks
requires an owner/admin role in the workspace, or the channel's creator for their own channel.

### WebSocket

Connect to `/api/ws?token=<accessToken>`. The server sends a `hello` frame with the user's
workspaces, unread counts, and online users, then pushes events:

`message.created`, `message.updated`, `message.deleted`, `reaction.updated`, `channel.created`,
`channel.updated`, `conversation.created`, `member.joined`, `user.updated`, `presence`,
`access.changed`, `notification`. Clients may send `{ "type": "ping" }` to get a `pong`; the server
heartbeats every 30 s.

## Features

### Sign-ups and approval

New accounts start as **pending** and see a waiting screen (no workspace access). Workspace
owners/admins see a **Sign-ups** entry in the sidebar with a badge; the dialog lists each applicant
(name, handle, email, requested date, optional "Who invited you" note) with Accept / Decline.

- **Accept** adds them to the workspace as a member, joins them to `#general`, and the waiting tab
  switches straight into the app.
- **Decline** blocks login (`403 SIGNUP_DECLINED`) until an admin approves them later.

Pending users are only listed while they belong to no workspace, so approved people drop off the
list automatically. Decisions are pushed over the socket (`access.changed`).

### Channels

The **+** next to "Channels" opens *Create a channel*: name, topic, public/private, and a member
picker (`POST /workspaces/:id/channels` with `memberIds`). Public channels are edited from the
channel header (**Edit**): rename/topic (live for everyone via `channel.updated`), invite, and remove
members. Private channel membership is managed by whoever invites people.

### Direct messages

**+** next to "Direct messages" opens a 1:1 chat. A conversation is one pair of workspace members,
so opening it from either side reuses the same thread (creation is idempotent). Only the two
participants can read it (others get `403`); it has its own unread badges, presence dots, sidebar
previews, and the same realtime behaviour as channels. Threads are channel-only.

### Messages

- Realtime create/edit/delete, reactions, threads (`parentId` + reply panel).
- Safe Markdown subset rendered as React nodes — no `innerHTML`:

  | Syntax | Result |
  | --- | --- |
  | `**bold**`, `_italic_` / `*italic*`, `~~strike~~` | bold, italic, strikethrough |
  | `` `code` `` and fenced code blocks | inline / block code |
  | `- item`, `1. item`, `> quote` | lists and blockquotes |
  | `\| a \| b \|` + `\|---\|---\|` | table |
  | `https://…`, `@username` | link, mention pill |

- Fenced blocks with a language (` ```js `) are syntax-highlighted and labelled; others render as
  plain code.
- Composer: toolbar, `Ctrl/Cmd+B/I/E`, `Enter` sends, `Shift+Enter` newline, `@` opens the member
  picker.
- **Lists**: typing `- `, `* ` or `1. ` at a line start opens a list. `Enter` continues it
  (`- `, or the next number), `Enter` on an empty item ends it. Inside a list, send with
  `Ctrl/Cmd+Enter`.
- **Edit last**: pressing `↑` in an empty composer loads your most recent message for editing.

### Team calendar

The **Team calendar** entry in the sidebar opens a month view of who is away from the office
(`GET /workspaces/:id/absences?from=YYYY-MM-DD&to=YYYY-MM-DD`). **Mark me out** records inclusive
first/last days plus an optional note; anyone can remove their own entries, and workspace
owners/admins can remove anyone's. The view lists who is out today, the people away on the
selected day, and everything coming up in the visible range. Entries also surface on each
member's profile card as an out-of-office/away banner, and an amber **Out** badge appears beside
away people in the sidebar's Direct messages and Members lists (hover it for the dates and note).

### Notifications

- **In-app**: unread badges, bold channel names, tab title `(n) Chat Time`, mention toast, bell
  dropdown, "Mentions & activity" view.
- **Push**: click **Enable** in the notification banner (shown on desktop and mobile) or use
  Preferences → Push notifications to subscribe the device. New channel and DM messages push to
  every member; each service worker shows the notification only when that device has no focused
  window, so minimized tabs and installed PWAs still alert. A newer message in the same channel
  re-alerts instead of silently replacing the previous one. The payload carries the unread total,
  mirrored onto the app icon with the Badging API (where supported). Turning push off is remembered
  per browser, so it is never re-subscribed silently; re-enable it from the same place. Requires
  HTTPS or `localhost`.
- **Sound**: chime per incoming message (triple chime for mentions); toggle under Preferences →
  Message sounds. Stored per browser (`tc.sound`); the first click/keypress arms audio.

### PWA and offline

- App branding is Geekgarden: the login page shows `/geekgarden-logo.png` (with the "Chat Time" /
  "Geekgarden Team Coordination" heading), and the favicon, Apple touch icon, notification icon and
  manifest icons are generated from `pwa/geekgarden-logo.png` by `python3 pwa/generate-icons.py`
  (writes `pwa/icons/*`, `web/public/favicon.ico` and `web/public/geekgarden-logo.png`; requires
  Pillow). The login background is an animated outer-space scene (`SpaceBackground.tsx`): drifting
  starfield, twinkling stars, shooting stars, floating code glyphs, a perspective grid and nebula
  glows, with motion disabled under `prefers-reduced-motion`.
- Installable from Chrome/Edge (desktop and Android) through `pwa/manifest.webmanifest` and the service
  worker; the sidebar shows **Install app** once the browser offers the prompt. iOS uses Safari's
  *Share → Add to Home Screen*. Requires HTTPS (or `localhost`).
- The worker caches the app shell (HTML, JS, CSS, icons, emoji/sticker assets) and the last-viewed
  channels, DMs, threads, members, unread counts and mentions. TanStack Query mirrors the same
  snapshots to localStorage, so a reload while offline still renders recent conversations with an
  "Offline — showing saved messages" indicator.
- Sending messages and presence need a live connection; the WebSocket and access-token refresh
  resume automatically when the network returns.
- Offline data is scoped to the signed-in account: the API cache and the persisted query snapshot
  are cleared on sign-out and before applying a new login/registration on that browser.

### Profiles and appearance

- Click any name or avatar to open a profile card (`GET /workspaces/:id/members/:userId`): role,
  join date, account age, email, online status, **Message** button. Emails are only included for
  workspace owners/admins (and for your own card); plain members see the rest without them.
- **Out-of-office status** comes from the team calendar: the card shows a banner with the date
  range and note for anyone currently away, or their next upcoming absence. Nothing extra to set —
  saving an absence with **Mark me out** updates the profile automatically.
- **Change password** (Preferences → Password): verifies the current password, stores an Argon2
  hash, revokes all refresh tokens (other devices are signed out), and issues a fresh session.
  Rate limited to 10 attempts/minute.
- **Sidebar color**: 8 presets plus a custom picker with live preview and contrast-checked text.
  Saved per browser (`tc.sidebarTheme`, `tc.sidebarCustom`) and drives the accent color.

### Attachments

Images and files via the paperclip, drag & drop, or paste. Streamed to `POST /api/attachments`
(max `UPLOAD_MAX_MB` each, 10 per message), stored under `UPLOAD_DIR`, linked to the message by
`attachmentIds` when sent. Images render as thumbnails with a lightbox; other files as download
chips. Downloads (`GET /api/attachments/:id`) check that the viewer belongs to the message's
channel/DM, send `X-Content-Type-Options: nosniff`, and force a download for anything that isn't an
inline-safe image or PDF. Unclaimed uploads are deleted when removed before sending.

**Code preview**: files with a programming extension (`.js`, `.ts`, `.tsx`, `.html`, `.css`, `.py`,
`.json`, `.go`, `.sql`, `.yaml`, `.md`, and more) open in a modal with Prism syntax highlighting,
line numbers, word-wrap toggle, copy, and download, instead of downloading straight away. Files are
read as text client-side (capped at 1 MB) through the same authenticated `GET /api/attachments/:id`.
The extension comes from the stored filename (uploads are kept as `.bin`), and Prism is a lazily
loaded chunk.

Storage keys are generated server-side, never derived from client file names. For multiple API
instances, use object storage (e.g. S3) or a shared `UPLOAD_DIR` volume.

### Incoming webhooks

Point any external tool at a channel: **Edit → Webhooks** (workspace owners/admins, or the channel's
creator) creates a secret URL. Plain members only see and manage webhooks on channels they created;
other channels' webhooks stay admin-only. `POST` JSON (or `text/plain`) to it and it appears in the
channel as a message authored by the webhook's name (e.g. "Metabase"), in realtime and counted
toward unread badges.

- **Payloads**: any JSON body. With a **template**, `{{path.to.field}}` is substituted from the body
  (array indexes like `{{rows.0.region}}` work). Without one, a `text`/`content` string is used
  verbatim; anything else becomes a readable key/value summary. Sending `text/plain` posts the body as
  is. Rendering is capped at the 8000-character message limit.
- **Notifications**: "Notify channel members" sends every channel member an in-app announcement and a
  desktop push (no mention badge is touched).
- **Metabase example**: alarm → Webhook → that URL; template `` **{{alert_name}}** — {{value}} ``.
- **Security**: only the token's SHA-256 is stored; the full URL is shown once (on create or rotate).
  Unknown, rotated and disabled URLs all answer `404`. Rotating stops the old URL immediately;
  "Enabled" pauses deliveries without losing the URL. Removing a webhook keeps its past messages.
- `APP_URL` must be reachable by the external platform (the URL is built from it). Requests are body-
  limited to 256 KiB and rate limited per webhook. Errors: `404` unknown/disabled, `415` unsupported
  content type, `422` payload rendered nothing.

## Deployment

One compose file, one app container: the image contains both the API and the built SPA
(`web/dist`), so FE and BE are served by the same Fastify process.

```bash
cd /srv/db-chatime && docker compose up -d          # database (once)
cd /home/devops/App-Internal/chatime
docker compose up -d --build                        # API + SPA on host port 4001
docker compose logs -f app
curl -fsS localhost:4001/api/health/ready           # {"ok":true,"db":"up"}
```

Set `NODE_ENV=production`, a strong `JWT_SECRET`, real `VAPID_*` keys, `APP_URL` and
`CHATIME_DATABASE_URL` in `.env`. Postgres is deployed separately — see
[Postgres on this server](#postgres-on-this-server-srvdb-chatime).

CI (`.github/workflows/deploy.yml`) builds `ghcr.io/geek-product/chatime:main-<sha>` and moves
`:latest`, copies `docker-compose.yml` and `deploy/deploy.sh` to `/opt/chatime`, writes that
environment's secrets from Infisical to `/opt/chatime/.env`, then runs `deploy.sh`, which pulls the
image and runs `docker compose up -d --no-build`. Infisical must define
`CHATIME_DATABASE_URL`, `JWT_SECRET`, `APP_URL`, `UPLOAD_MAX_MB` and `CLIENT_ORIGIN`; `VAPID_*` is
optional and only forwarded when both keys are present.

### Enabling Web Push on a deployed server

Three things must be true on the server, otherwise the app runs without notifications:

1. **HTTPS.** Browsers only expose service workers and `PushManager` on secure origins
   (`https://…`, or `http://localhost`). If the app is opened as `http://<server-ip>:4001`, push
   cannot work. Put the container behind TLS (reverse proxy or tunnel) and set `APP_URL` to that
   `https://` URL.
2. **VAPID keys in the server environment.** Add `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and
   `VAPID_SUBJECT=mailto:you@example.com` to the same Infisical environment; the deploy workflow
   writes them into `/opt/chatime/.env` (and warns in the job log if they are missing). To read an
   existing pair locally, run `grep '^VAPID_PUBLIC_KEY=' .env` for the public key — it is safe to
   share — and keep the private key off any chat or ticket. If `.env` has no pair yet,
   `npm run gen:vapid` generates one (it refuses to overwrite an existing pair). Generate the pair
   once and keep it: changing the keys invalidates every existing subscription.
3. **One subscription per browser/device.** After redeploying, open the app over HTTPS and click
   **Enable** in the banner (or Preferences → Push notifications), then allow notifications in the
   browser prompt.

Confirm it took effect with `docker compose logs --tail 50 app` — the line
`[push] Web Push is disabled ...` must be absent — and with `GET /api/push/key` from a logged-in
session, which should return `{ "enabled": true }`.

`npm start` serves the API and the built SPA (`web/dist`) from one process; unknown non-`/api` paths
fall back to `index.html` for client-side routing.
