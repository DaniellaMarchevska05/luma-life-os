import { test, expect, type Page } from "@playwright/test";
const id = "4uLU6hMCjMI75M1A2tKUQC";
const track = {
  id,
  name: "A quiet song for a very long November afternoon",
  artists: ["A test artist", "Another artist"],
  album: "Test album",
  image_url: "https://i.scdn.co/image/fixture",
  url: `https://open.spotify.com/track/${id}`,
  uri: `spotify:track:${id}`,
  played_at: "2026-11-14T10:00:00Z",
  explicit: false,
};
async function cover(page: Page) {
  await page.route("https://i.scdn.co/**", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="#b4c9b2"/><circle cx="50" cy="50" r="28" fill="#e8dcbd"/></svg>',
    }),
  );
}

test("dashboard shows most recent track with safe app and browser links at small widths", async ({
  page,
}) => {
  await cover(page);
  await page.route("**/api/integrations/spotify/recent", (route) =>
    route.fulfill({ json: { status: "connected", track } }),
  );
  await page.goto("/");
  const widget = page.getByRole("region", {
    name: "Recently played on Spotify",
  });
  await expect(widget.getByText(track.name, { exact: true })).toBeVisible();
  await expect(
    widget.getByRole("link", {
      name: `Open ${track.name} in the Spotify app`,
      exact: true,
    }),
  ).toHaveAttribute("href", track.uri);
  await expect(
    widget.getByRole("link", {
      name: `Web player: ${track.name}`,
      exact: true,
    }),
  ).toHaveAttribute("href", track.url);
  const song = widget.locator(".spotify-song");
  await expect(song).toHaveAttribute("href", track.url);
  await expect(song).toHaveAttribute(
    "title",
    `${track.name} — A test artist, Another artist`,
  );
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 720 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    const bounds = await widget.boundingBox();
    expect(bounds!.width).toBeLessThanOrEqual(width);
  }
});

test("disconnected widget leads to settings without inventing a song", async ({
  page,
}) => {
  await page.route("**/api/integrations/spotify/recent", (route) =>
    route.fulfill({
      json: { status: "not_connected", configured: false, track: null },
    }),
  );
  await page.goto("/");
  const widget = page.getByRole("region", {
    name: "Recently played on Spotify",
  });
  await expect(widget.locator(".spotify-song")).toHaveCount(0);
  await widget.getByRole("button", { name: "Connect Spotify" }).click();
  await expect(
    page.getByRole("heading", { name: "A connected life" }),
  ).toBeVisible();
});

test("empty history and provider errors have recoverable honest states", async ({
  page,
}) => {
  let status = "empty";
  await page.route("**/api/integrations/spotify/recent", (route) =>
    status === "error"
      ? route.fulfill({
          status: 502,
          json: { detail: "Spotify is unavailable right now." },
        })
      : route.fulfill({ json: { status, track: null } }),
  );
  await page.goto("/");
  await expect(
    page.getByText(
      "Play a song on Spotify. Your latest listen will appear here.",
    ),
  ).toBeVisible();
  status = "error";
  await page.reload();
  await expect(
    page.getByText("Spotify is unavailable right now.", { exact: true }),
  ).toBeVisible();
  status = "empty";
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(
    page.getByText(
      "Play a song on Spotify. Your latest listen will appear here.",
    ),
  ).toBeVisible();
  status = "rate_limited";
  await page.reload();
  await expect(
    page.getByText("Spotify needs a moment. We’ll check again shortly."),
  ).toBeVisible();
});

test("Spotify setup enables explicit authorization without pretending to connect", async ({
  page,
}) => {
  let configured = false,
    connected = false,
    authorizations = 0;
  await page.route("**/api/integrations", (route) =>
    route.fulfill({
      json: [
        {
          id: "spotify",
          name: "Spotify",
          status: connected ? "connected" : "not_configured",
          description: "Recently played",
        },
      ],
    }),
  );
  await page.route("**/api/integrations/setup", (route) =>
    route.fulfill({
      json: {
        editable: true,
        spotify_client_configured: configured,
        spotify_redirect_uri:
          "http://127.0.0.1:5173/api/integrations/spotify/callback",
        google_client_configured: false,
        google_redirect_uri: "",
        google_calendar_id: "primary",
        notion_database_id: "",
      },
    }),
  );
  await page.route("**/api/integrations/spotify/configure", (route) => {
    expect(route.request().postDataJSON()).toEqual({
      client_id: "a".repeat(32),
    });
    configured = true;
    return route.fulfill({ json: { configured: true } });
  });
  await page.route("**/api/integrations/spotify/authorize", (route) => {
    authorizations++;
    return route.fulfill({
      json: { url: "https://accounts.spotify.com/authorize?state=fixture" },
    });
  });
  await page.route("https://accounts.spotify.com/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<h1>Spotify sign-in fixture</h1>",
    }),
  );
  await page.goto("/#settings");
  await expect(
    page.getByRole("button", { name: "Connect Spotify", exact: true }),
  ).toBeDisabled();
  await expect(page.getByLabel("Spotify client ID")).not.toBeVisible();
  await page.getByText("Spotify developer setup", { exact: true }).click();
  await page.getByLabel("Spotify client ID").fill("a".repeat(32));
  await page.getByRole("button", { name: "Save Spotify app setup" }).click();
  await expect(
    page.getByRole("button", { name: "Connect Spotify", exact: true }),
  ).toBeEnabled();
  expect(authorizations).toBe(0);
  await expect(page.getByText("Not connected", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Connect Spotify", exact: true })
    .click();
  await expect(page).toHaveURL(/^https:\/\/accounts\.spotify\.com\/authorize/);
  expect(authorizations).toBe(1);
  connected = true;
  await page.route("**/api/integrations/spotify/connection", (route) => {
    connected = false;
    return route.fulfill({ json: { disconnected: true } });
  });
  await page.goto("/?spotify=connected#settings");
  await expect(
    page.getByText("Spotify is connected. Your last song is on My day."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Disconnect Spotify" }).click();
  await expect(
    page.getByRole("button", { name: "Connect Spotify", exact: true }),
  ).toBeEnabled();
});
