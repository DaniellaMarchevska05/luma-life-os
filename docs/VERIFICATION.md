# Verification

## Local acceptance — 11 November 2026

- Backend: **30 Pytest tests passed**, including the PostgreSQL/pgvector integration test. Fixtures cover AI action evaluations, authentication, approval replay/staleness, idempotency, provider failures, retrieval, and mocked realtime tool approval.
- An isolated PostgreSQL 17 instance with pgvector passed fresh Alembic migration and schema-drift checks, vector retrieval, and transaction rollback. The temporary server was stopped and its data removed afterward. An initial harness invocation incorrectly enabled demo mode for the authentication tests; removing that harness override restored their intended configuration and the entire suite passed without source changes.
- Ruff lint and formatting, strict Mypy, and pip-audit passed. Fresh SQLite Alembic upgrade and schema-drift check passed.
- Frontend: ESLint, TypeScript, and Vite production build passed. npm audit reported no known vulnerabilities.
- Playwright: all 16 full-stack browser/extension tests passed. The final sticky-note test also passed after extending it to exercise actual pointer dragging and persisted coordinates alongside keyboard movement and reload/edit behavior.
- Four extension unit tests passed. The unpacked Chromium extension test verified actual blocked navigation, session persistence, rule removal, and expired-session recovery.
- Desktop and mobile browser inspection completed. Responsive acceptance covers 390, 768, 1280, and 1440 pixels. UI review corrected metadata contrast, short-screen sidebar scrolling, mobile hidden-navigation focusability, and note overlap.
- Actionlint, Git whitespace validation, and Gitleaks source and Git-history scans passed. A separate browser check confirmed the chat composer remained visible and usable at 1280 × 500 pixels.

The [overview screenshot](images/overview.png) shows the running application with seed data, not a design mockup.

## Independent review

Herdr frontend and backend agents reviewed each other's implementation. All identified high/medium findings were corrected, including static worklet delivery under CSP, stable retry bodies, durable approval UI, focus-save recovery, logout/refresh races, date boundaries, and sticky-note layering. Lead retained stylesheet ownership and incorporated the backend agent's accessibility review. See [review notes](REVIEW.md).

## Remote and credential-dependent checks

GitHub Actions is configured to test PostgreSQL/pgvector and fresh migrations, build both containers, and boot the complete Compose stack. Docker was unavailable on the local machine. GitHub runs were still queued without assigned jobs when this record was written; remote results must be checked in [PR #1](https://github.com/DaniellaMarchevska05/luma-life-os/pull/1). Container execution is pending, not a passed check.

No live OpenAI, Google Calendar, Notion, or Langfuse credentials were supplied. Their adapters and failure paths were tested using controlled provider responses; real account access and microphone-to-provider conversations remain setup-time checks. Live Open-Meteo weather was exercised successfully. Shopping remains an explicitly fictional catalogue with search links.

The app has not been deployed to a public host. The repository is private, so CodeQL requires the account's GitHub Code Security entitlement and the documented enable flag. Extension and web focus timers are independent. This is a single-owner application; production requires password authentication and HTTPS.
