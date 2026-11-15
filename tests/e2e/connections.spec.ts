import { test, expect } from "@playwright/test";

test("connection setup verifies privately and makes sync available", async ({
  page,
}) => {
  let connected = false;
  let configured = false;
  await page.route("**/api/integrations", (route) =>
    route.fulfill({
      json: [
        {
          id: "google",
          name: "Google Calendar",
          description: "Read-only calendar import.",
          status: "not_configured",
        },
        {
          id: "notion",
          name: "Notion",
          description: "Search shared pages.",
          status: connected ? "connected" : "not_configured",
        },
      ],
    }),
  );
  await page.route("**/api/integrations/setup", (route) =>
    route.fulfill({
      json: {
        editable: true,
        google_client_configured: false,
        google_redirect_uri:
          "http://127.0.0.1:5173/api/integrations/google/callback",
        google_calendar_id: "primary",
        notion_database_id: "",
      },
    }),
  );
  await page.route("**/api/integrations/notion/configure", (route) => {
    const body = route.request().postDataJSON();
    expect(body).toEqual({ token: "fixture-private-token", database_id: "" });
    configured = true;
    connected = true;
    return route.fulfill({ json: { connected: true } });
  });
  await page.route("**/api/integrations/notion/sync", (route) =>
    route.fulfill({
      json: { status: "connected", imported: 0, tasks_imported: 0 },
    }),
  );
  await page.goto("/#settings");
  await page.getByRole("heading", { name: "A connected life" }).waitFor();
  const notion = page
    .locator(".connection-group")
    .filter({ has: page.getByText("Notion", { exact: true }) });
  await notion.getByRole("button", { name: "Set up", exact: true }).click();
  const token = page.getByLabel("Notion connection token");
  await expect(token).toHaveAttribute("type", "password");
  await token.fill("fixture-private-token");
  await page.getByRole("button", { name: "Verify and connect Notion" }).click();
  await expect(
    notion.getByRole("button", { name: "Sync", exact: true }),
  ).toBeVisible();
  expect(configured).toBe(true);
  expect(
    await page.evaluate(() =>
      JSON.stringify({ ...localStorage, ...sessionStorage }),
    ),
  ).not.toContain("fixture-private-token");
  await notion.getByRole("button", { name: "Sync", exact: true }).click();
  await expect(page.locator(".connection-notice")).toContainText(
    "Share pages with your Notion connection",
  );
});

test("failed token verification preserves retry and never claims connected", async ({
  page,
}) => {
  await page.route("**/api/integrations", (route) =>
    route.fulfill({
      json: [
        {
          id: "notion",
          name: "Notion",
          description: "Read shared pages",
          status: "not_configured",
        },
      ],
    }),
  );
  await page.route("**/api/integrations/setup", (route) =>
    route.fulfill({
      json: {
        editable: true,
        google_client_configured: false,
        google_redirect_uri:
          "http://127.0.0.1:5173/api/integrations/google/callback",
        google_calendar_id: "primary",
        notion_database_id: "",
      },
    }),
  );
  await page.route("**/api/integrations/notion/configure", (route) =>
    route.fulfill({
      status: 422,
      json: { detail: "Notion rejected this token." },
    }),
  );
  await page.goto("/#settings");
  await page.getByRole("button", { name: "Set up", exact: true }).click();
  await page
    .getByLabel("Notion connection token")
    .fill("fixture-invalid-token");
  await page.getByRole("button", { name: "Verify and connect Notion" }).click();
  await expect(page.getByRole("alert")).toContainText("Notion rejected");
  await expect(
    page.getByRole("button", { name: "Sync", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Verify and connect Notion" }),
  ).toBeEnabled();
});

async function googleSetup(
  page: import("@playwright/test").Page,
  initialConfigured = false,
  initialConnected = false,
) {
  const state = {
    configured: initialConfigured,
    connected: initialConnected,
    authorized: 0,
  };
  await page.route("**/api/integrations", (route) =>
    route.fulfill({
      json: [
        {
          id: "google",
          name: "Google Calendar",
          description: "Read-only calendar import.",
          status: state.connected ? "connected" : "not_configured",
        },
      ],
    }),
  );
  await page.route("**/api/integrations/setup", (route) =>
    route.fulfill({
      json: {
        editable: true,
        google_client_configured: state.configured,
        google_redirect_uri:
          "http://127.0.0.1:5173/api/integrations/google/callback",
        google_calendar_id: "primary",
        notion_database_id: "",
      },
    }),
  );
  await page.route("**/api/integrations/google/authorize", (route) => {
    state.authorized++;
    return route.fulfill({
      json: {
        url: "https://accounts.google.com/o/oauth2/v2/auth?client_id=fixture-client",
      },
    });
  });
  await page.route("https://accounts.google.com/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<h1>Google account chooser fixture</h1>",
    }),
  );
  return state;
}

test("Google Connect guides setup, imports a file privately, then opens sign-in", async ({
  page,
}) => {
  const state = await googleSetup(page);
  await page.route("**/api/integrations/google/configure", (route) => {
    expect(route.request().postDataJSON()).toEqual({
      client_id: "fixture.apps.googleusercontent.com",
      client_secret: "fixture-google-secret",
      calendar_id: "primary",
    });
    state.configured = true;
    return route.fulfill({ json: { configured: true } });
  });
  await page.goto("/#settings");
  await expect(page.getByLabel("Google client secret")).not.toBeVisible();
  await page
    .getByRole("button", { name: "Connect Google", exact: true })
    .click();
  await expect(
    page.getByText("Google connection setup", { exact: true }),
  ).toBeFocused();
  await expect(page.getByLabel("Google client secret")).toBeVisible();
  const upload = page.getByLabel("Import Google setup file (.json)");
  await upload.setInputFiles({
    name: "invalid.json",
    mimeType: "application/json",
    buffer: Buffer.from("not json"),
  });
  await expect(page.getByRole("alert")).toContainText(
    "isn’t a valid Google setup file",
  );
  expect(state.configured).toBe(false);
  const web = {
    client_id: "fixture.apps.googleusercontent.com",
    client_secret: "fixture-google-secret",
    redirect_uris: ["http://wrong.example/callback"],
  };
  await upload.setInputFiles({
    name: "wrong.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ web })),
  });
  await expect(page.getByRole("alert")).toContainText(
    "Add the callback address",
  );
  await expect(page.getByLabel("Google client secret")).toHaveValue("");
  web.redirect_uris = [
    "http://127.0.0.1:5173/api/integrations/google/callback",
  ];
  await upload.setInputFiles({
    name: "client.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ web })),
  });
  await expect(page.getByLabel("Google client secret")).toHaveValue(
    "fixture-google-secret",
  );
  expect(state.configured).toBe(false);
  expect(state.authorized).toBe(0);
  expect(
    await page.evaluate(() =>
      JSON.stringify({ ...localStorage, ...sessionStorage }),
    ),
  ).not.toContain("fixture-google-secret");
  await page
    .getByRole("button", { name: "Save and sign in with Google" })
    .click();
  await expect(page).toHaveURL(/^https:\/\/accounts\.google\.com\//);
  expect(state.authorized).toBe(1);
});

test("configured Google connects directly and rejects an unexpected authorization host", async ({
  page,
}) => {
  await googleSetup(page, true);
  await page.route("**/api/integrations/google/authorize", (route) =>
    route.fulfill({ json: { url: "https://untrusted.example/login" } }),
  );
  await page.goto("/#settings");
  await expect(page.getByLabel("Google client ID")).not.toBeVisible();
  await page
    .getByRole("button", { name: "Connect Google", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "Unexpected Google authorization address",
  );
  await expect(page).toHaveURL(/#settings$/);
  await expect(
    page.getByRole("button", { name: "Connect Google", exact: true }),
  ).toBeEnabled();
});

test("connected Google keeps sync and disconnect without developer forms", async ({
  page,
}) => {
  const state = await googleSetup(page, true, true);
  await page.route("**/api/integrations/google/sync", (route) =>
    route.fulfill({ json: { status: "connected", imported: 3 } }),
  );
  await page.route("**/api/integrations/google/connection", (route) => {
    expect(route.request().method()).toBe("DELETE");
    state.connected = false;
    return route.fulfill({ json: { connected: false } });
  });
  await page.goto("/#settings");
  await page.getByRole("button", { name: "Sync", exact: true }).click();
  await expect(page.locator(".connection-notice")).toContainText(
    "3 calendar events synced.",
  );
  await page.getByRole("button", { name: "Manage", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Reconnect Google" }),
  ).toBeVisible();
  await expect(page.getByLabel("Google client secret")).not.toBeVisible();
  await page.getByRole("button", { name: "Disconnect from Luma" }).click();
  await expect(
    page.getByRole("button", { name: "Connect Google", exact: true }),
  ).toBeEnabled();
  await expect(page.locator(".connection-notice")).toContainText(
    "Imported records are kept",
  );
});

test("cancelled Google connection explains retry without exposing developer instructions", async ({
  page,
}) => {
  await googleSetup(page, true);
  await page.goto("/?google=cancelled#settings");
  await expect(page.getByRole("alert")).toContainText(
    "Try again and allow read-only calendar access",
  );
  await expect(page.getByLabel("Google client ID")).not.toBeVisible();
  await expect(page).toHaveURL(/\/#settings$/);
  await expect(
    page.getByRole("button", { name: "Connect Google", exact: true }),
  ).toBeEnabled();
});

test("callback copy succeeds or provides a manual fallback", async ({
  page,
  context,
}) => {
  await googleSetup(page);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/#settings");
  await page
    .getByRole("button", { name: "Connect Google", exact: true })
    .click();
  await page.getByRole("button", { name: "Copy callback address" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Address copied." }),
  ).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "http://127.0.0.1:5173/api/integrations/google/callback",
  );
  await page.evaluate(() => {
    navigator.clipboard.writeText = async () => {
      throw new Error("denied");
    };
  });
  await page.getByRole("button", { name: "Copy callback address" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Select and copy" }),
  ).toBeVisible();
});

test("setup save failures do not start Google sign-in and keep entered details", async ({
  page,
}) => {
  const state = await googleSetup(page);
  await page.route("**/api/integrations/google/configure", (route) =>
    route.fulfill({
      status: 503,
      json: { detail: "Could not save setup. Try again." },
    }),
  );
  await page.goto("/#settings");
  await page
    .getByRole("button", { name: "Connect Google", exact: true })
    .click();
  await page
    .getByLabel("Google client ID")
    .fill("fixture.apps.googleusercontent.com");
  await page.getByLabel("Google client secret").fill("fixture-google-secret");
  await page
    .getByRole("button", { name: "Save and sign in with Google" })
    .click();
  await expect(page.getByRole("alert")).toContainText("Could not save setup");
  expect(state.authorized).toBe(0);
  await expect(page.getByLabel("Google client secret")).toHaveValue(
    "fixture-google-secret",
  );
});
