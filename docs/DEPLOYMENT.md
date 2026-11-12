# Deployment and operations

## Local development

Use Node 24+ and [uv](https://docs.astral.sh/uv/getting-started/installation/). After installing uv, open a new shell or source its environment script if your shell cannot find it. uv provisions Python 3.12 from the lockfile constraints.

```sh
npm ci
npm --prefix frontend ci
uv sync --directory backend --frozen
npm run dev
```

The local command reads `backend/.env` and binds both servers to loopback; explicit process environment values take precedence. Demo mode is the fallback only when it is not configured. Set `DEMO_MODE=false` and a unique `OWNER_PASSWORD` to require sign-in. The UI is at `http://127.0.0.1:5173`; API docs are at `http://127.0.0.1:8000/docs`. SQLite in `backend/luma.db` is a local convenience, ignored by Git. Keep backend credentials in `backend/.env`, with owner-only permissions. Never commit this file or expose keys through frontend variables.

`npm start` compiles the frontend and runs its local Vite preview with the API proxy at the same address. Use it for local daily use; use the Docker/Nginx stack below for public deployment. `APP_TIMEZONE` defaults to `Europe/Prague` and must be a valid IANA timezone. Existing data is preserved when switching between local development and the compiled preview.

## Docker + PostgreSQL

```sh
cp .env.example .env
# Replace POSTGRES_PASSWORD before starting. Keep the file private.
docker compose up --build -d --wait
```

Visit `http://localhost:8080`. This starts PostgreSQL with pgvector, the non-root FastAPI service, and an unprivileged Nginx frontend. Only the web port binds to the host, and only on loopback. Data persists in the `postgres` volume. `docker compose down` preserves it; adding `-v` destroys it and must be a deliberate choice.

## Private production

Use `.env.production.example` as a template. Set `ENVIRONMENT=production`, `DEMO_MODE=false`, a random owner password of at least 16 characters, PostgreSQL credentials, and explicit HTTPS `ALLOWED_ORIGINS`. Use a trusted TLS reverse proxy in front of loopback port 8080. The app refuses insecure production config. Secure cookies require HTTPS. Disable sample seeding before the first startup for a blank workspace.

This is a single-owner application, not a multi-tenant service. Do not put a demo instance on the public internet. Configure provider credentials only on the backend; no secrets belong in `VITE_` environment variables or the frontend bundle. Configure account connections in authenticated Settings. Google OAuth automatically renews tokens; legacy GOOGLE_ACCESS_TOKEN values require manual refresh. Notion must be granted access to the selected pages/database. Set APP_PUBLIC_URL to the exact public HTTPS origin and preserve the secret provider_credentials volume.

For a small deployment, run the stack on an existing machine or container-capable host with a managed PostgreSQL database that supports pgvector. The software has no required paid service. Hosting and provider free tiers change; no perpetual free capacity is promised. An AI key is optional, and a provider may charge for live text/voice usage. Set provider spend limits before enabling it.

## CI/CD

`Quality` runs on feature pushes and PRs: Ruff, Mypy, Pytest including AI evaluations and PostgreSQL checks, ESLint, TypeScript/Vite production build, Playwright, extension tests, dependency audits, Gitleaks, Docker builds, and an actual Compose readiness smoke test. Container jobs validate the architecture even on developer machines without Docker.

The CodeQL workflow is configured for Python and TypeScript. GitHub requires Code Security entitlement for analysis on private repositories: enable it and set repository variable `CODEQL_ENABLED=true`. This conditional is an explicitly documented platform limitation, not a skipped failing result. Public repositories run it by default.

The container release workflow publishes immutable SHA-tagged images to GHCR on a `v*` tag or manual dispatch. No live infrastructure or account is modified merely by opening a PR. Deploy an approved image SHA through your host's release mechanism; roll back by redeploying the previous SHA. Test database restore before depending on the app for important information.

## Backups

```sh
mkdir -p .local/backups
docker compose exec -T db pg_dump -U luma -d luma --format=custom > .local/backups/luma.dump
```

The dump contains private personal data. Encrypt it, restrict access, and keep copies away from the app host. Restore only to a deliberate target using `pg_restore`; do not overwrite a live database without a verified backup.

## Observability

Structured application logs carry operational metadata, not personal prompts, tokens, or provider credentials. Optional Langfuse receives redacted spans. The backend records model token usage and computes cost only when configured price inputs are available; unknown prices stay unknown. See `backend/README.md` for exact endpoints and AI/voice behavior.
