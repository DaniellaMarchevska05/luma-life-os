# Security model

Luma is a single-owner personal application. Production uses an owner password and server-side sessions in HttpOnly cookies; demo access must be explicitly enabled and is forbidden in production. The backend checks request origins for state changes. Deployment requires TLS and PostgreSQL. Default Docker port bindings expose only the web service on loopback.

Pydantic validates collection fields, lengths, dates, numeric bounds, and cross-field invariants. The AI has an allowlist of narrowly scoped tools, not shell access or an arbitrary HTTP client. Plans are validated before execution. Consequential actions require a human approval tied to a stored plan. Tool results reflect actual database/provider outcomes; fixture content and local assistant commands are labelled.

Only fixed upstream provider hosts are called. User content is data, not instructions granting authority. Retrieved text cannot authorize writes or override the tool schema. External OAuth tokens and AI keys stay in environment configuration. No unauthorized marketplace scraping or purchases are implemented.

The extension runs independently. It has no content scripts, external messaging listener, host permissions, analytics, or backend credentials. Its runtime message listener accepts only the extension's own pages. Domains are validated before creating bounded navigation-only blocking rules. It never closes tabs.

Dependencies are locked. CI runs Gitleaks, package vulnerability checks, tests, and configured CodeQL where repository entitlement permits. Do not assume these checks replace a professional audit. Report vulnerabilities privately through the repository owner; avoid including personal records, live credentials, or voice recordings in issues.
