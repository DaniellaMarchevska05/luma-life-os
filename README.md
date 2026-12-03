# Luma — a little more you

A personal AI life OS with a romantic editorial workspace for plans, focus, books, movement, habits, things to learn, and things worth waiting for. React and TypeScript meet a persistent FastAPI backend, with an action-taking LangGraph assistant and a Chrome focus companion.

![Luma running with sample daily plans, habits, reading and notes](docs/images/overview.png)

## Run it

Requirements: Node 24+ and [uv](https://docs.astral.sh/uv/getting-started/installation/). uv installs Python 3.12 automatically.

```sh
npm ci
npm --prefix frontend ci
uv sync --directory backend --frozen
npm run dev
```

Open **http://127.0.0.1:5173**. The local command reads private configuration from `backend/.env`; environment variables override it. Without configuration it enables a demo workspace with sample data saved in `backend/luma.db`. Set `DEMO_MODE=false` and a unique `OWNER_PASSWORD` to require sign-in. Changes survive reloads and server restarts. Without an AI key, assistant commands are explicitly labelled demo commands.

For daily local use with the compiled frontend, run `npm start`. It builds the frontend and starts both services on loopback at the same URL. This is a local production-build preview, not the public deployment server. Public hosting uses the authenticated HTTPS/PostgreSQL configuration below. Keep `OPENAI_API_KEY` in `backend/.env`, never in frontend variables. `APP_TIMEZONE` controls the assistant's local date and daily summary; it defaults to `Europe/Prague`.

For PostgreSQL + pgvector, use Docker:

```sh
cp .env.example .env
# Set POSTGRES_PASSWORD to a random value in .env.
docker compose up --build -d --wait
```

Open **http://localhost:8080**. See [deployment and operations](docs/DEPLOYMENT.md) for private HTTPS deployment, secrets, backups, and container releases.

## Your personal space

| Space            | What you can do                                                                                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| My day           | See weather, daily priorities, scheduled events, focus, reading, rituals, and weekly workout completion together                           |
| Calendar & tasks | Create and edit events and tasks, assign priorities and dates, complete tasks, import Google Calendar                                      |
| Focus time       | Set custom focus/break minutes, run a reload-safe timer, and save completed focus sessions                                                 |
| My bookshelf     | Preview custom cover/text colors, update reading progress, and manage a yearly goal                                                        |
| Movement & body  | Log workouts and waist, hips, and glutes measurements; see progress charts                                                                 |
| Little rituals   | Create habits, record daily check-ins, and see consistency over time                                                                       |
| Thought board    | Arrange smaller notes freely; choose shapes/sizes, format text, search emojis by category and skin tone, preview, zoom and find every note |
| My wishlist      | Organize categories and saved links; expand relevant pictured sample finds for each wish                                                   |
| Ask Luma         | Ask about saved information and request validated application actions; approve consequential changes                                       |
| Settings         | Edit your profile, connect Google/Notion/Spotify, and manage account access                                                                |

In **Settings → Edit profile**, choose a JPEG, PNG or WebP photo (up to 10 MB). Drag the photo directly to reposition it; pinch or scroll over it to zoom. Keyboard users can focus the photo and use arrow keys to move, plus/minus to zoom, and Home to reset. Choose **Done cropping**, then **Save changes**. Use **Adjust crop** to refine a saved photo; choose the original file again to recover areas outside its saved crop. You can replace or remove it there; cancelling keeps your saved photo. Uploads are resized to a small avatar before saving.

In an editor, press **⌘Enter** on Mac or **Ctrl+Enter** to save. Required fields still need to be complete; plain Enter in a note starts a new line.

The [Chrome extension](extension/README.md) adds real navigation blocking, grouping duplicate website tabs, and a private focus journal. It runs independently of the web timer and does not transmit browsing history.

## AI and integrations

The assistant uses LangGraph to plan, validate, request approval, execute an allowlisted tool, and respond. Pydantic structured outputs constrain live model plans. Local retrieval indexes application content; PostgreSQL uses pgvector and development SQLite uses the same deterministic hashed representation in process. This is inexpensive lexical vector retrieval, not a claim of hosted semantic embeddings.

Without an AI key, try **“plan my day”**, **“add task: Read 20 pages”**, or **“find Czech”**. These are deterministic commands, not an impersonated live language model. Add `OPENAI_API_KEY` on the backend to enable the configured text and realtime voice models. Browser dictation is an explicitly labelled separate fallback. It keeps listening through browser silence restarts, shows words as they arrive, and appends to the current draft when resumed. Stop, Send, editing the draft, or closing chat ends dictation; permission/network errors preserve the draft and require an explicit retry.

Create your personal login in **Settings → Your account → Create my account**. Choose a username and a password of at least 15 characters; your existing workspace stays intact. You can also create it from the signed-out screen using the temporary workspace password once. After setup, that temporary password stops working. Sign in with your chosen username/password, and change your password in Settings. This installation has one private owner account, not public multi-user signup. Save the password in your password manager; email recovery is not configured.

In chat, enable **Read replies aloud** to hear new written replies, or choose **Listen** beneath an answer. **Stop**, starting the microphone, or closing chat stops playback. This opt-in setting lasts while chat is open. Narration uses an AI-generated Marin voice through the server's OpenAI connection; text remains available if audio fails. Realtime voice conversations already speak and are not narrated twice. See the [speech integration lifecycle note](backend/README.md#spoken-written-replies) before a long-term deployment.

Google Calendar and Notion use real HTTP adapters. Connect them from authenticated Settings: **Connect Google** opens sign-in when ready, or guides the one-time app setup when needed. Import Google’s downloaded Web application JSON file to fill the credentials, then choose **Save and sign in with Google**; Google uses read-only OAuth with token renewal; Notion verifies an internal connection token and imports only shared content. They never silently claim an external sync without credentials. Shopping recommendations are sample data with honest source labels and outbound search links; Luma does not scrape marketplaces, contact sellers, purchase anything, or invent live availability. Provider configuration and exact limitations are in [backend/README.md](backend/README.md).

Connect **Spotify** in Settings to show your last played song, artist, and album artwork on **My day**. Tap the song to open its Spotify link; your device handles the app or web player. Explicit **App** and **Web** shortcuts are also available. Luma only reads recently played history; it does not control playback. The operator must first register a Spotify app and enter its client ID under **Spotify connection setup**; **Save and sign in with Spotify** continues directly to account authorization. No client secret is needed. Development-mode Spotify apps require a Premium app owner and allowlisted users. See the [Spotify setup and limits](backend/README.md#spotify-last-played) for details.

## Architecture

```text
React + TypeScript + Vite
          │ same-origin REST / WebSocket
          ▼
FastAPI + Pydantic ─── LangGraph plan → validate → approve → execute → respond
          │                    │                    │
          │                    └─ retrieval          └─ optional OpenAI / Langfuse
          ▼
PostgreSQL + pgvector (production) / SQLite (local)
          │
          └─ records, search index, sessions, conversations, approvals, usage

Chrome MV3 companion → browser-local blocker, tab groups, focus journal
```

This is intentionally a **single-owner** application. Production requires authentication and HTTPS; demo mode is rejected in production. See [security](docs/SECURITY.md), [API contract](docs/CONTRACT.md), and [design rationale](docs/DESIGN.md).

## Verify

```sh
uv run --directory backend ruff check app tests migrations
uv run --directory backend ruff format --check app tests migrations
uv run --directory backend mypy app
uv run --directory backend pytest -q
npm --prefix frontend run lint
npm --prefix frontend run build
npm run test:extension
npx playwright install chromium
npm run test:e2e
```

Playwright starts the app if it is not already running. Tests exercise persistence, task CRUD, note positioning, reading validation, assistant approval, focus timers, responsive navigation, and a real unpacked Chromium extension. The backend suite includes provider failure cases, authentication, idempotency, evaluation fixtures, and optional PostgreSQL tests using `TEST_DATABASE_URL`.

CI also checks dependencies and secrets, builds containers, and starts the PostgreSQL-backed Docker stack. CodeQL is configured; private repository analysis requires GitHub Code Security and `CODEQL_ENABLED=true`. Container releases publish immutable SHA tags to GHCR on version tags or manual dispatch.

See [verification results and limits](docs/VERIFICATION.md) for the checks actually run.

## Project map

- `frontend/` — React application, design tokens and self-hosted assets
- `backend/` — FastAPI, database, AI, provider adapters, tests and evaluations
- `extension/` — Chrome Manifest V3 companion and unit tests
- `tests/e2e/` — full-stack browser and extension acceptance tests
- `infra/`, `compose.yaml` — non-root Docker images and reverse proxy
- `.github/workflows/` — quality, security and container release automation
- `docs/` — architecture contract, design, security, deployment, and verification notes

## Delivery notes

The interface follows the user's 23 visual references: blush stationery, editorial serif and script typography, satin/chrome artwork, celestial accents and scrapbook notes. The references guided the design; their third-party images are not distributed. See [design rationale](docs/DESIGN.md). No live provider credentials or hosting account were required to build and test local functionality. Credential-dependent calls must be verified against your own account after setup; examples are never presented as proof those services ran.

Assets: Manrope, Cormorant Garamond and Great Vibes are self-hosted under the SIL Open Font License; Phosphor icons are MIT licensed. The satin/chrome artwork is original. See [asset credits](docs/ASSETS.md).
