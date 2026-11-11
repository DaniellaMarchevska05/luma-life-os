# Luma focus companion

An unpacked Chrome Manifest V3 extension. No external service, sign-in, page injection, analytics, or network requests. Timers and the last 365 focus records stay in Chrome local storage. The app and extension timers are independent; focus journals can be exported as JSON.

1. Open `chrome://extensions` in Chrome 120 or newer.
2. Enable **Developer mode**, choose **Load unpacked**, select this `extension/` directory.
3. Pin Luma. Select a duration and distracting domains, then **Begin focus**.
4. **Group tabs by website** groups duplicate hostnames in the current window, excluding pinned and internal tabs. It never closes tabs.
5. Stop early with **End session**. Incomplete sessions are recorded separately.

The browser's block page is intentional. Only top-level navigation is blocked; it does not interfere with third-party resources inside allowed sites. Already-open pages remain visible until their next navigation. Chrome alarms and dynamic rules survive service worker suspension. On browser restart, expired sessions are reconciled and blocking is removed. Uninstalling the extension removes its rules.

Permissions: `declarativeNetRequest` blocks specified domains without inspecting response bodies; `alarms` ends sessions reliably; `storage` saves local settings/history; `tabs` reads hostnames only for grouping; `tabGroups` labels the groups. No host permissions or externally connectable surface are requested. Website history is never transmitted.

Run unit tests from the project root with `npm run test:extension`. A real Chromium extension smoke test is included in `tests/e2e/extension.spec.ts`.

References: [Chrome declarativeNetRequest](https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest), [Chrome tabGroups](https://developer.chrome.com/docs/extensions/reference/api/tabGroups).
