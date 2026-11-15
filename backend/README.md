# Luma backend

Python 3.12, FastAPI, SQLAlchemy async, LangGraph, SQLite for local development and PostgreSQL + pgvector for production. Owns only `backend/`; the API shapes follow `../docs/CONTRACT.md`.

## Run and verify

From the repository root:

```sh
uv sync --directory backend --frozen
DEMO_MODE=true uv run --directory backend uvicorn app.main:app --host 127.0.0.1 --port 8000 --no-access-log
uv run --directory backend pytest
uv run --directory backend ruff check app tests migrations
uv run --directory backend ruff format --check app tests migrations
uv run --directory backend mypy app
uv run --directory backend pip-audit
```

`GET /api/health` is public database readiness. `/docs` and `/openapi.json` are available only outside production. SQLite's relative database path resolves from the backend working directory. The lockfile targets Python 3.12. Tests use isolated temporary databases, mocked network providers, and deterministic AI eval cases in `tests/fixtures/ai_evals.json`. Set `TEST_DATABASE_URL=postgresql+asyncpg://...` to run the optional pgvector integration test against a dedicated test database. No Docker/PostgreSQL service was available in the implementation environment, so local PostgreSQL verification is explicitly skipped unless that variable is supplied.

## Configuration

Environment variables override `backend/.env` when launched with `uv --directory backend`. Never place API keys in frontend configuration. Stable names:

| Variable | Default / behavior |
| --- | --- |
| `APP_ENV` | `development`, `test`, or `production`. `ENVIRONMENT` is a backward-compatible alias; `APP_ENV` wins when both are present. |
| `DEMO_MODE` | `false`. Explicit `true` bypasses authentication for local demos. Never allowed in production. |
| `DATABASE_URL` | `sqlite+aiosqlite:///./luma.db`. Production requires `postgresql+asyncpg://...`. |
| `OWNER_PASSWORD` | Bootstrap password before personal account setup; ignored for login after an account exists. Production still requires a bootstrap secret of at least 16 characters. |
| `ALLOWED_ORIGINS` | Comma-separated exact origins. Development defaults to localhost:5173, 127.0.0.1:5173, localhost:8000. Production requires HTTPS origins. |
| `SESSION_TTL_SECONDS` | 86400. Opaque server-side session cookie; only SHA-256 token digests are persisted. |
| `SEED_DEMO_DATA` | `true`. Realistic fictional Prague state is seeded once, never reseeded after deletion. Production always omits sample collections; initial profile defaults to Daniella/Prague and is editable. |
| `OPENAI_API_KEY` | Empty selects deterministic demo assistant; populated enables live structured planning and voice. |
| `OPENAI_MODEL` | `gpt-4.1-mini`, configurable for an account-supported Responses structured-output model. |
| `OPENAI_REALTIME_MODEL` | `gpt-realtime`, configurable for an account-supported Realtime model. |
| `OPENAI_SPEECH_MODEL` | `gpt-4o-mini-tts`; see the speech integration lifecycle note below. |
| `APP_TIMEZONE` | `Europe/Prague`; validated IANA timezone for live assistant date context and daily summaries. |
| `OPENAI_INPUT_COST_PER_MILLION`, `OPENAI_OUTPUT_COST_PER_MILLION` | Optional USD rates; empty/whitespace values normalize to unset. Cost is `null` without both rates; token counts still recorded. Configure current account/model pricing; no invented cost estimates. |
| `GOOGLE_ACCESS_TOKEN` | Optional bearer OAuth access token with Calendar read access. |
| `GOOGLE_CALENDAR_ID` | `primary`. |
| `NOTION_TOKEN` | Optional internal integration token. |
| `NOTION_DATABASE_ID` | Optional. When supplied, imports matching database pages as tasks as well as retrieval documents. |
| `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY` | Both required to enable metadata-only ingestion. |
| `LANGFUSE_HOST` | `https://cloud.langfuse.com`; configure your trusted deployment. |

Production startup fails when authentication, database, or origin requirements are missing. Put production behind HTTPS; cookie is HttpOnly, Secure in production, SameSite=Lax. Origin and Fetch-Metadata checks protect writes; websocket handshakes require an allowed Origin and owner session. Password login has a durable ten-attempt/five-minute limit. Logout revokes the server-side session. Do not expose demo mode on a public interface. Settings provides Google OAuth setup with automatic token renewal and a verified Notion internal connection form.

## Personal owner account

The installation has one private owner workspace. `GET /api/auth/account` exposes registration status and demo mode; the username is returned only to an authenticated owner. `POST /api/auth/register` accepts `username`, `password`, and optionally `setup_password`. Registration requires a valid existing owner session or the configured bootstrap password, is disabled in demo mode, and is rejected once an account exists. All checks and creation share the database mutation lock, so simultaneous claims cannot create multiple owners. There is no unrestricted public registration or separate tenant isolation.

Usernames are case-insensitive ASCII letters/digits/dot/underscore/hyphen, 3–32 characters. Chosen passwords are 15–128 characters and preserve whitespace. The server stores a unique 16-byte salt and scrypt hash (`N=2^17`, `r=8`, `p=1`, 32-byte derived key), computed off the event loop. The internal account record is excluded from workspace state, retrieval indexing, and generic collection CRUD. No schema migration is needed. Auth mutations bypass idempotency-response storage; validation errors omit input values.

Once registered, `POST /api/auth/login` requires the chosen username and password; the environment bootstrap password is not a fallback. `POST /api/auth/password` requires the owner session, current password, and new password. Registration and password changes revoke all stored sessions and issue one new HttpOnly cookie. Existing Realtime connections are not forcibly closed immediately, but tool execution rechecks authentication. Login, registration authorization, and password confirmation share the durable ten-failed-attempts/five-minute limit. Cross-site/origin restrictions apply to every mutation.

Setup preserves every existing profile, collection, conversation, and integration. No email verification/recovery service is configured; the UI asks the owner to save their chosen credentials. Losing the password requires maintenance with trusted server/database access; changing `OWNER_PASSWORD` does not bypass a registered account. Back up and protect the database, which now also holds the account hash.

## Persistence, API additions, migrations

All lifestyle collections, focus sessions, profile, conversations, approvals, sessions, idempotency results, retrieval documents, and aggregate AI runs are persisted. Writes serialize via SQLite `BEGIN IMMEDIATE` or a PostgreSQL transaction advisory lock; this is intentionally a single-owner workload, not a multi-tenant service. Application writes, retrieval updates, conversation updates and approval consumption commit together. DB failures roll back local effects.

Contract-compatible additions:

- `PATCH /api/profile` accepts a partial profile and returns the full profile.
- `GET /api/assistant/conversations/{id}` returns persisted bounded conversation history (latest 100 messages).
- `Idempotency-Key` on authenticated POST/PATCH/DELETE returns the original response on replay. Reusing a key with another method/path/body returns 409. Keys are durable and currently have no automatic expiry; retain them for the desired replay horizon.
- `POST /api/{collection}` omits `id`; IDs are server assigned. `PATCH` validates the merged item; unknown fields and cross-collection IDs are rejected. `focus_sessions.duration` accepts zero for sub-minute interrupted sessions.

Persisted refinement fields (POST/PATCH and `GET /api/state`):

| Model field | Validation / default |
| --- | --- |
| `Book.text_color` | Six-digit `#RRGGBB` hex; default `#292329`. |
| `Sticker.shape` | `rectangle`, `rounded`, `circle`, `ticket`; default `rectangle`. |
| `Sticker.width` | Integer 140–360 inclusive; default 180. |
| `Wishlist.url`, `Wishlist.image_url` | Absolute HTTP(S) reference strings, at most 2,048 characters; default empty string. Explicit null normalizes to empty. Reject credentials, whitespace/control characters, backslashes and other schemes. URLs are canonicalized on writes. The server never resolves/fetches these links or images. |
| `Wishlist.max_price` | Optional number 0–10,000,000; omitted/null means no budget. Existing numeric values retain their meaning, including zero. |
| `Profile.weekly_workout_goal` | Integer 0–21 inclusive; default 3. Zero disables the numeric goal. |

These fields live in the existing JSON records; **no physical schema migration or data backfill is needed**. State reads merge only missing refinement defaults into a fresh response dictionary, preserving all stored values and legacy keys without mutating records. Normal writes validate and persist full models; unknown fields remain rejected. Existing sticker coordinates and user content are preserved. Environment variable names and deployment requirements are unchanged.

Startup `create_all` is **initial empty-schema bootstrap only**, not schema migration. A versioned Alembic baseline is included. On a fresh production DB, before starting the API:

```sh
cd backend
uv run alembic upgrade head
```

On an existing DB initialized by this version's `create_all`, verify it matches the baseline, back it up, then use `uv run alembic stamp 0001` once. Do not run the initial migration over existing tables. Future schema changes require a reviewed Alembic revision (`uv run alembic revision --autogenerate -m 'description'`), backup, migration test, and `upgrade head` before deploying the matching app. Alembic `downgrade base` destroys all application tables and is only for disposable test databases. Container migration commands require copying `backend/alembic.ini` and `backend/migrations/` alongside `app/`; the normal app entrypoint remains `app.main:app`.

The pgvector extension must be installed and enabled by the database administrator. Startup currently checks/creates the extension if absent, so first bootstrap must have that permission. Store DB files/volumes with owner-only access and use encrypted backups. Resetting a database deletes personal data and is never an automatic startup step.

## Assistant and retrieval

The actual LangGraph is `plan → validate → approval → execute → respond`, branching from approval directly to respond when waiting for consent. Live planning uses a Pydantic structured `Plan` via Responses `parse`, `store=False`, SDK timeout/retry limits and a 65-second overall deadline. Retrieved text is explicitly untrusted context. Model output never executes Python, shell, arbitrary HTTP, purchases, or arbitrary tool names. Each tool is resolved against a closed allowlist and revalidated with the same collection models as REST. Any live-model mutation requires an approval, as does every voice mutation and every deletion. Only explicit `POST /api/assistant/approve` can grant approval; no voice/model approval tool exists.

Allowlisted operations: state summary, local document search, add/complete/delete task, typed create/update across all lifestyle collections, and habit check-in. Google-imported events are read-only to the assistant. Ambiguous titles fail rather than selecting a random target. Pending approvals expire after 15 minutes, include a concrete preview, persist across restarts, revalidate the target snapshot, and replay without executing twice. Rejecting approval performs no action. Outbound integration writes are not supported.

Credential-free deterministic commands execute actual local operations:

```text
plan my day
add task: Water the plants
complete task: Water the plants
delete task: Water the plants
find Pilates
add event: Coffee with Klára | 2026-11-12T10:00:00+01:00 | 2026-11-12T11:00:00+01:00
add sticker: Weekend | Visit the farmers market
update sticker: Weekend | Bring a tote bag
check in habit: Morning movement
update book: The Creative Act | 200
```

Demo mode is a command parser, not a language model. Unsupported commands explain available syntax. All reported actions come from actual tool execution. Natural-language planning requires a configured live provider.

RAG indexes saved collection records and imported Notion page content. A deterministic 256-dimensional hashed bag-of-words embedding keeps retrieval local and avoids external embedding costs. PostgreSQL orders by pgvector cosine distance; SQLite uses the equivalent local score. This is lexical retrieval, **not a pretrained semantic embedding model**. Returned matches include stable source IDs. Record edits/deletions update/remove their retrieval documents in the same transaction. A future semantic embedding provider would require reindexing with versioned dimensions/model metadata.

Aggregate runs contain model, mode, allowed tool name, stages, duration, token counts and optional configured-rate cost. JSON request logs contain a random request ID, route **name**, method, status and duration. They omit URLs, IDs in URLs, queries, bodies, responses, cookies and credentials. Langfuse receives only the same aggregate run metadata via ingestion; no auto-instrumentation, prompts, retrieved content, conversation IDs, or transcripts. Disable Uvicorn access logs in production to avoid raw URL logging. Conversations necessarily contain private content in your database; no voice audio is stored by this backend.

## Integrations and shopping

- **Google Calendar:** real read-only HTTP sync, up to 20 pages of 250 events in the next 90 days, including date-only all-day events. Stable source IDs upsert without duplicates; cancellations returned by the provider remove imported events. This is a bounded forward-window import, not a full bidirectional or incremental calendar replica. HTTP failures roll back partial local import. Access tokens are verified on sync; `connected` means credentials configured, not a continuous health guarantee.
- **Notion:** real read-only search with pagination, up to 1,000 accessible pages and the first 100 top-level blocks per page. Nested blocks and additional block pages are not imported. With `NOTION_DATABASE_ID`, matching database pages also map title, status/checkbox completion and the first date property into local tasks in category `Notion`. Re-sync mirrors provider fields; local changes to imported tasks may be overwritten. Without a database ID, sync indexes pages only. There is no remote write or deletion reconciliation.
- **Weather:** Open-Meteo live current weather, Prague coordinates or city geocoding, ten-minute successful-response cache, bounded HTTP timeout/retries. Failure returns `source=unavailable` and null temperature, never a fabricated forecast.
- **Shopping:** Exactly six pictured fictional secondhand examples with illustrative prices/conditions: mug (`01`), mushroom lamp (`02`), cardigan (`04`), crossbody bag (`05`), Christmas tree (`19`) and Christmas pillow (`20`). `GET /api/shopping/recommendations?wish_id=ID` returns only that wish's matches; an unknown/cross-collection ID returns 404, no relevant product returns `[]`. Omitting `wish_id` returns all wish groups in stable wish-ID order. Matching uses an explicit supported product family from the query (title fallback), then requires Christmas/Xmas items for seasonal requests. Category alone never matches; unknown product families return no results. Per-wish query/title, budget and deterministic UTC-day scoring are retained; with one representative per supported family there is currently at most one matching result per wish. Above-budget examples are explicitly labelled; a null budget means no budget set. This small catalogue is not a general semantic product search.
- Each recommendation retains `id,title,price,currency,source,url,reason,is_demo` and adds `wishlist_id,wishlist_title,query,image,image_index,image_alt`. IDs are unique per wish/product. Outbound `url` is a Vinted search using that wish's query, never a claimed current listing. Every result has `is_demo=true`; no scraping, availability, or live-price claims.
- Representative sample images use `/art/shopping-samples.png`, a 3-column × 2-row sheet: `image_index` 0 tree, 1 Christmas pillow, 2 mug, 3 lamp, 4 cardigan, 5 bag. `image_alt` identifies an illustrative sample. Every returned catalogue recommendation uses its matching sheet cell. Unpictured catalogue variants (including the espresso set and brass lamp) have been removed. Unsupported product families such as vases, books and yoga blocks return `[]`, never unrelated substitutes or unpictured placeholder cards. The nullable image response fields remain backward-compatible for future providers. Clients must crop the specified cell and retain sample labelling. Fresh demo databases seed tree/pillow wishes; existing databases are never reseeded.

Unconfigured Google/Notion return `not_configured` with no writes. Provider errors are sanitized. The integration sync deadline is 60 seconds; read/search requests retry transient failures at most twice with backoff. No remote mutations are retried.

## Spotify last played

The **My day** widget reads `GET /v1/me/player/recently-played?limit=1` with the single `user-read-recently-played` scope. It shows the latest supported track returned by Spotify, not a claim of current playback. Podcasts and local tracks are not supported. Track metadata is held only in a short-lived process cache; it is not written into workspace records, retrieval, or assistant context. Artwork is restricted to Spotify's HTTPS image CDN. Song links are constructed from validated track IDs. The primary HTTPS link uses Spotify/device link handling; explicit App and Web links are provided. Installed-app handoff depends on browser and OS settings and is not inferred with timers. Luma cannot play, pause, or change music.

In **Settings → A connected life → Spotify connection setup**, the operator registers a Web API app in the [Spotify developer dashboard](https://developer.spotify.com/dashboard), adds the exact callback displayed by Luma, and saves its client ID. No client secret is requested. `APP_PUBLIC_URL` must match the browser origin: Spotify accepts HTTPS or an HTTP loopback IP such as `127.0.0.1`; it does not accept `localhost`. **Connect Spotify** opens setup when credentials are missing and sign-in when ready. **Save and sign in with Spotify** saves configuration and immediately starts account authorization; connected status still requires successful consent. Spotify's [development-mode restrictions](https://developer.spotify.com/documentation/web-api/tutorials/february-2026-migration-guide) require a Premium app owner and allowlisted accounts, with a five-user limit for new development apps. This Luma installation remains single-owner.

Endpoints: authenticated `POST /api/integrations/spotify/configure` saves `{client_id}`; `POST /api/integrations/spotify/authorize` creates a redirect URL; `GET /api/integrations/spotify/callback` exchanges the code; `GET /api/integrations/spotify/recent` returns track/status; `DELETE /api/integrations/spotify/connection` disconnects. Configuration and authorization are disabled in demo mode. PKCE uses S256; state is session-bound, one-use, and expires after ten minutes. Tokens use the existing private credential file, never browser storage. Access renewal handles refresh-token rotation, and invalid refresh credentials require reconnecting. Disconnect removes stored tokens and cached metadata but leaves the client ID for future connections; revoke the grant in Spotify separately if desired. OAuth attempts/cache are process-local, with connection operations serialized to prevent a concurrent refresh from undoing disconnect.

Successful recent-history reads are cached for 30 seconds. The visible dashboard polls every 60 seconds and refreshes on return to the tab subject to a cooldown. API and token-endpoint rate limits honor a bounded 30–3,600-second Retry-After delay. Empty history, unavailable service, revoked access, and unconfigured accounts have explicit UI states. Tests use simulated provider responses, including token rotation, rate limits, authorization failures, concurrent disconnect, and responsive browser rendering. Real account authorization and installed-app handoff require verification on the owner's account/device after app setup.

## Spoken written replies

`POST /api/assistant/speech` accepts `{ "text": "..." }` (1–3,000 characters) and returns uncached MP3 audio. It requires the owner session and allowed Origin, uses Marin, and never invokes tools, approves actions, or writes workspace records. The browser splits longer replies and plays every segment in order. Audio is kept transiently in memory; no application audio files or database records are created. The text is sent to OpenAI for synthesis. Two requests per application process may run concurrently, each with a 45-second deadline and no automatic provider retry. Client Stop cancels playback; synthesis already running upstream may still finish.

**Lifecycle limitation:** OpenAI's [Speech API documentation](https://developers.openai.com/api/docs/guides/text-to-speech) announces shutdown of the default TTS model on **January 6, 2027**. This implementation uses the currently available literal-text narration endpoint. Before that date, migrate this adapter to the recommended Realtime workflow; changing the model string alone is insufficient. The written chat and existing live-voice path remain separate. Browser tests cover playback coordination with simulated audio; physical speaker output and Safari autoplay behavior require device verification.

## Voice WebSocket protocol

`WS /api/voice` uses the same owner cookie and exact allowed Origin. Missing credentials: server accepts, emits `{"type":"error","code":"not_configured","message":"…"}`, then closes. Unauthenticated or disallowed-origin handshakes close 1008. Browser speech recognition remains a separately labelled frontend fallback, not a simulated realtime provider.

When configured, the server connects to `wss://api.openai.com/v1/realtime?model=...` using server-only credentials and a server-owned session configuration. Audio is raw **PCM16LE, mono, 24 kHz**, base64 encoded in JSON; no WAV headers.

Client → server allowed events:

```json
{"type":"input_audio_buffer.append","audio":"BASE64_PCM"}
{"type":"input_audio_buffer.commit"}
{"type":"input_audio_buffer.clear"}
{"type":"response.create"}
{"type":"response.cancel"}
```

Server VAD is enabled. With server VAD, let turn detection commit/create automatically; use manual commit/create only when intentionally controlling a completed buffered utterance. Client `session.update`, tool definitions, arbitrary conversation injection and function outputs are rejected. Frames are limited to 100 KB; idle timeout is 60 seconds, session maximum ten minutes, maximum 30 application tool calls. Keys never appear in browser events.

Server → client forwards Realtime JSON events such as `session.created`, `session.updated`, `response.output_audio.delta` (`delta` base64 PCM), `response.output_audio_transcript.delta`, `response.done`, and provider errors. The server offers one function, `app_command({message})`, whose invocation runs the same validated, transactional assistant with forced mutation approvals. Its concrete result is emitted as:

```json
{"type":"luma.assistant.result","result":{"message":"Please approve this change…","conversation_id":"…","actions":[],"approval":{"id":"…","summary":"…"},"mode":"live"}}
```

**This exact event name and `result` key are coordinated with the frontend.** UI renders the pending action and asks the owner to approve/reject through the existing REST endpoint. It must never autoapprove. The tool's result is also returned upstream so speech can honestly explain that approval is pending. Generic disconnect/provider failures emit `error` / `voice_unavailable` where possible. Raw provider audio is never passed into application CRUD directly.

Implementation references: [OpenAI structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs), [OpenAI Realtime conversations](https://developers.openai.com/api/docs/guides/realtime-conversations).


### Account connection setup

Use **Settings → A connected life → Connect Google** to choose a Google account and approve read-only access. When app configuration is missing, Connect opens and focuses **Google connection setup**. The callback address has a copy button with a manual fallback. The owner can import Google’s downloaded Web application JSON file to fill client credentials locally: the browser checks the 64 KiB size limit, expected credential fields, and exact callback match. Import never saves or authorizes automatically, and nothing is put in browser storage. Manual entry remains available. **Save and sign in with Google** saves configuration and immediately starts OAuth; only a successful callback establishes connected status. Configured accounts continue directly to Google sign-in. The default calendar stays primary, with a collapsed option to change it. Notion still uses **Set up**. Demo mode cannot save credentials. Google requires a Web application OAuth client, enabled Calendar API, configured consent screen and the exact redirect URI shown in the form. The requested scope is `calendar.events.readonly`; authorization uses session-bound, expiring, one-use state and PKCE. Sessions use Lax cookies for the top-level return; Origin and Fetch-Metadata checks still reject cross-site writes. Testing-mode Google apps may require reauthorization after seven days. OAuth attempts are process-local and must be restarted after an application restart.

Notion uses an internal connection token with Read content permission. Add that connection to each page/database in Notion. Luma verifies identity and read access before saving. All accessible pages remain indexed; an optional database ID additionally selects pages to import as tasks. No Google/Notion writes are performed. Successful complete Google syncs reconcile removed events within the current 90-day window while preserving local events and history. Notion still reads up to the first 100 top-level blocks per page and does not reconcile deleted pages.

Credentials are stored server-side in `PROVIDER_CREDENTIALS_PATH` (default `.local/providers.json`, mode 0600, atomic replacement), not in app records or browser storage. Docker persists this file on the `provider_credentials` volume at `/data/providers.json`. Protect and back up this volume as secret material. `APP_PUBLIC_URL` must match the browser origin and OAuth callback registration; production requires HTTPS. Credential validation errors omit inputs. Access logs are disabled in supplied launchers/proxy so OAuth codes do not enter URL logs.

Disconnect removes Luma's stored authorization and stops sync; it preserves imported data and does not revoke the provider-side grant. Revoke that grant separately in Google/Notion if desired. Existing environment tokens remain supported, with explicit disconnect overrides saved locally. Multiple API processes need shared OAuth-attempt storage before enabling multi-worker deployment.
