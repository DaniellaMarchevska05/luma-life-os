import { test, expect, type Page } from "@playwright/test";

const chosenPassword = "three calm mornings together";
async function authHarness(page: Page, signedIn = false) {
  let authenticated = signedIn;
  let registered = false;
  let password = chosenPassword;
  const requests: { path: string; body: Record<string, string> }[] = [];
  await page.route("**/api/state", (route) =>
    authenticated
      ? route.continue()
      : route.fulfill({
          status: 401,
          json: { detail: "Authentication required" },
        }),
  );
  await page.route("**/api/auth/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const body =
      route.request().method() === "POST" ? route.request().postDataJSON() : {};
    if (route.request().method() === "POST") requests.push({ path, body });
    if (path.endsWith("/status"))
      return route.fulfill({ json: { authenticated, demo_mode: false } });
    if (path.endsWith("/account"))
      return route.fulfill({
        json: {
          registered,
          username: registered && authenticated ? "daniella" : null,
          demo_mode: false,
        },
      });
    if (path.endsWith("/register")) {
      if (!authenticated && body.setup_password !== "temporary-fixture-secret")
        return route.fulfill({
          status: 401,
          json: { detail: "Invalid credentials" },
        });
      registered = true;
      authenticated = true;
      password = body.password;
      return route.fulfill({
        json: { registered: true, username: "daniella", demo_mode: false },
      });
    }
    if (path.endsWith("/login")) {
      if (body.username !== "daniella" || body.password !== password)
        return route.fulfill({
          status: 401,
          json: { detail: "Invalid credentials" },
        });
      authenticated = true;
      return route.fulfill({ json: { authenticated: true, demo_mode: false } });
    }
    if (path.endsWith("/logout")) {
      authenticated = false;
      return route.fulfill({ json: { authenticated: false } });
    }
    if (path.endsWith("/password")) {
      if (body.current_password !== password)
        return route.fulfill({
          status: 403,
          json: { detail: "Invalid credentials" },
        });
      password = body.password;
      return route.fulfill({ json: { updated: true } });
    }
    return route.abort();
  });
  return requests;
}
async function fillRegistration(page: Page, setup = false) {
  await page.getByLabel("Username").fill("daniella");
  if (setup)
    await page
      .getByLabel("Temporary workspace password")
      .fill("temporary-fixture-secret");
  await page.getByLabel("Choose a password").fill(chosenPassword);
  await page.getByLabel("Confirm password").fill(chosenPassword);
}

test("create from login, sign out, and return with chosen credentials", async ({
  page,
}) => {
  const requests = await authHarness(page);
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Your own little space." }),
  ).toBeVisible();
  await page.setViewportSize({ width: 320, height: 568 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await fillRegistration(page, true);
  await page
    .getByRole("button", { name: "Create my account", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Your life, in bloom." }),
  ).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(
    page.getByRole("button", { name: "Open Luma assistant", exact: true }),
  ).toBeVisible();
  expect(requests.find((r) => r.path.endsWith("/register"))?.body).toEqual({
    username: "daniella",
    password: chosenPassword,
    setup_password: "temporary-fixture-secret",
  });
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByText("Signed in as daniella.")).toBeVisible();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Welcome back." }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Create my account", exact: true }),
  ).toHaveCount(0);
  await page.getByLabel("Username").fill("daniella");
  await page.getByLabel("Password", { exact: true }).fill(chosenPassword);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Open Luma assistant", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() =>
      JSON.stringify({ ...localStorage, ...sessionStorage }),
    ),
  ).not.toContain(chosenPassword);
});

test("settings upgrades existing workspace and changes password with confirmation", async ({
  page,
}) => {
  const requests = await authHarness(page, true);
  await page.goto("/#settings");
  await page
    .getByRole("button", { name: "Create my account", exact: true })
    .click();
  await expect(page.getByLabel("Temporary workspace password")).toHaveCount(0);
  await fillRegistration(page);
  await page.getByLabel("Confirm password").fill("a different long password");
  await page
    .getByRole("button", { name: "Create my account", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("don’t match");
  expect(requests).toHaveLength(0);
  await page.getByLabel("Confirm password").fill(chosenPassword);
  await page
    .getByRole("button", { name: "Create my account", exact: true })
    .click();
  await expect(page.getByText(/Your account is ready/)).toBeVisible();
  await page
    .getByRole("button", { name: "Change password", exact: true })
    .click();
  await page.getByLabel("Current password").fill("wrong password");
  await page.getByLabel("New password").fill("four bright evenings together");
  await page
    .getByLabel("Confirm password")
    .fill("four bright evenings together");
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page.getByRole("alert")).toContainText("Invalid credentials");
  await expect(
    page.getByRole("button", { name: "Sign out", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Current password").fill(chosenPassword);
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page.getByText(/Password updated/)).toBeVisible();
});

test("registration failure retains fields and saving disables form switching", async ({
  page,
}) => {
  await authHarness(page);
  let finish!: () => void;
  const waiting = new Promise<void>((resolve) => {
    finish = resolve;
  });
  await page.route("**/api/auth/register", async (route) => {
    await waiting;
    return route.fulfill({
      status: 503,
      json: { detail: "Please retry shortly" },
    });
  });
  await page.goto("/");
  await fillRegistration(page, true);
  await page
    .getByRole("button", { name: "Create my account", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Use the temporary login instead" }),
  ).toBeDisabled();
  finish();
  await expect(page.getByRole("alert")).toContainText("Please retry shortly");
  await expect(page.getByLabel("Choose a password")).toHaveValue(
    chosenPassword,
  );
  await expect(
    page.getByRole("button", { name: "Create my account", exact: true }),
  ).toBeEnabled();
});

test("account settings can cancel drafts without submitting or retaining passwords", async ({
  page,
}) => {
  const requests = await authHarness(page, true);
  await page.goto("/#settings");
  const create = page.getByRole("button", {
    name: "Create my account",
    exact: true,
  });
  await create.click();
  await fillRegistration(page);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(create).toBeFocused();
  expect(requests).toHaveLength(0);
  await create.click();
  await expect(page.getByLabel("Choose a password")).toHaveValue("");
  await expect(page.getByLabel("Username")).toHaveValue("");
  await fillRegistration(page);
  await create.click();
  await expect(page.getByText(/Your account is ready/)).toBeVisible();
  const change = page.getByRole("button", {
    name: "Change password",
    exact: true,
  });
  await change.click();
  await page.getByLabel("Current password").fill(chosenPassword);
  await page.getByLabel("New password").fill("another private password draft");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(change).toBeFocused();
  expect(
    requests.filter((item) => item.path.endsWith("/password")),
  ).toHaveLength(0);
  await change.click();
  await expect(page.getByLabel("Current password")).toHaveValue("");
  await expect(page.getByLabel("New password")).toHaveValue("");
});
