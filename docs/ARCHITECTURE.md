# Architecture and decisions

## Runtime boundaries

The browser serves one React/TypeScript application through Vite in development and Nginx in Docker. All app API requests use the same origin under `/api`; the reverse proxy also upgrades the voice WebSocket. The browser never receives provider secrets. The Chrome companion is intentionally a separate browser-local runtime: it groups tabs and blocks navigation through Chrome APIs that a web page cannot safely access.

FastAPI uses async I/O for persistence and upstream HTTP. Every persisted application collection has a strict Pydantic schema. A single-owner records table stores typed JSON payloads, and a document table maintains their retrieval representation. This reduces nine near-identical CRUD implementations while keeping field validation at the boundary. It is not an unrestricted JSON document API: unsupported collections and unknown fields fail validation.

SQLite allows a real persistent local run without credentials or Docker. Production requires PostgreSQL. PostgreSQL supplies pgvector distance search and transaction-scoped advisory locking. SQLite uses `BEGIN IMMEDIATE` for equivalent single-owner mutation serialization. A session is never shared across requests.

## Actions and approval

The assistant compiles an explicit LangGraph workflow: plan, validate, approval decision, execute, respond. With a configured provider, the planner returns a Pydantic-validated structured plan. Credential-free command mode is deterministic and labelled. Both paths use the same executor. Mutations never run by interpreting an arbitrary model string as code.

Each consequential plan is saved with its approval, expiry, and relevant target snapshot. Execution revalidates the target and rejects stale approvals. Stored approval results make repeated approval requests replay-safe across process restarts. REST mutation idempotency keys bind the key to method, path, and request body; reuse for a different mutation is rejected. Transactions roll back if providers or validators fail.

Voice exposes a narrowly scoped `app_command` function. It sends requests through the same workflow with approval required for every mutation, and sends `luma.assistant.result` to the frontend. There is no voice tool for granting approval. The audio bridge accepts a restricted client event set, validates PCM16/base64 frames and checks origin/session before connection and tool execution.

## Retrieval

Application records and imported Notion content are indexed into deterministic 256-dimensional hashed token vectors. PostgreSQL executes cosine-distance ordering through pgvector; SQLite computes the equivalent score locally. The representation is a lightweight lexical fallback, not a semantic model. It keeps personal text local for indexing and makes tests reproducible. Only selected retrieved context is supplied to the live planner when the user configures a provider.

A semantic embedding provider can be added behind the index function, but changing embedding dimensions requires a deliberate database/index migration. Retrieved text is labelled as untrusted data in the planner instructions and cannot enlarge the tool allowlist.

## Integrations

Google Calendar imports a bounded future window and paginates results. Notion imports accessible page content and tasks from a configured database. These are read-only upstream integrations; local edits do not imply a write back to Google or Notion. Google currently accepts an operator-supplied access token, rather than shipping an incomplete OAuth onboarding flow. Credentials need renewal externally.

Shopping uses an illustrative secondhand catalogue, with deterministic daily ranking against saved preferences. External links open marketplace searches. There are no background crawlers, seller contacts, purchases, or invented live listings. This provider boundary can later accept a licensed inventory API without changing the UI contract.

## Observability and privacy

Operational logs are structured JSON with request and run metadata. Tokens and optional configured cost rates are recorded per assistant run. Optional Langfuse receives allowlisted metadata only. Application content, audio, passwords, and provider keys are excluded from tracing. Provider usage may incur charges, so prices are configurable rather than embedded as permanently correct constants.

## Deliberate limits

This version serves one owner. Adding multi-user tenancy requires owner columns, database row-level isolation, per-user OAuth storage, and per-user budgets before exposing it to multiple people. A single transaction lock is appropriate for one person's writes; it should be replaced with scoped locking before scaling to multiple tenants. Current schema migration and upgrade procedures are documented in the backend README.

There is no scheduler contacting shopping services daily. The date changes the reproducible recommendation ranking when requested. The Chrome companion and web focus timer have separate journals. Cloud deployment is prepared through containers and CI/CD; no hosting account is assumed or secretly provisioned.
