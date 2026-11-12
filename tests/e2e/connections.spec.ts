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
