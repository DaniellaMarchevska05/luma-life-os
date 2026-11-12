import { test, expect } from "@playwright/test";

test("assistant drawer focuses its composer, closes with Escape and restores its launcher", async ({
  page,
}) => {
  await page.goto("/");
  const launcher = page.getByRole("button", {
    name: "Open Luma assistant",
    exact: true,
  });
  await launcher.click();
  await expect(
    page.getByRole("textbox", { name: "Message Luma" }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Close assistant" }),
  ).toHaveCount(0);
  await expect(launcher).toBeFocused();
});

test("missing stored conversation retains the draft and can restart without duplicate bubbles", async ({
  page,
}) => {
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "luma.chat.v1",
      JSON.stringify({
        conversation: "missing-conversation",
        messages: [{ id: "welcome", role: "assistant", text: "Hello" }],
        busy: false,
        request: null,
      }),
    ),
  );
  const calls: {
    body: { message: string; conversation_id?: string };
    key: string | undefined;
  }[] = [];
  await page.route("**/api/assistant/chat", async (route) => {
    calls.push({
      body: route.request().postDataJSON(),
      key: route.request().headers()["idempotency-key"],
    });
    await route.fulfill(
      calls.length === 1
        ? { status: 404, json: { detail: "Conversation not found" } }
        : {
            status: 200,
            json: {
              message: "Your new conversation is ready.",
              conversation_id: "new-conversation",
              mode: "demo",
              actions: [],
              approval: null,
            },
          },
    );
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Open Luma assistant", exact: true })
    .click();
  const composer = page.getByRole("textbox", { name: "Message Luma" });
  await composer.fill("Help me plan a calm afternoon");
  await composer.press("Enter");
  await expect(page.getByRole("alert")).toContainText(
    "ready to send as a new conversation",
  );
  await expect(composer).toHaveValue("Help me plan a calm afternoon");
  await composer.press("Enter");
  await expect(
    page.getByText("Your new conversation is ready.", { exact: true }),
  ).toBeVisible();
  await expect(page.locator(".message.user")).toHaveCount(1);
  expect(calls).toHaveLength(2);
  expect(calls[0].body.conversation_id).toBe("missing-conversation");
  expect(calls[1].body.conversation_id).toBeUndefined();
  expect(calls[0].key).not.toBe(calls[1].key);
});

test("navigation opens the next view at its top while keeping focus on the content", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("heading", { name: "Your life, in bloom." }).waitFor();
  await page.evaluate(() =>
    window.scrollTo(0, document.documentElement.scrollHeight),
  );
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "My bookshelf", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Between the pages." }),
  ).toBeVisible();
  await expect(page.locator("#main-content")).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
});

test("assistant approval describes a task without exposing its serialized payload", async ({
  page,
}) => {
  await page.route("**/api/assistant/chat", (route) =>
    route.fulfill({
      status: 200,
      json: {
        message: "Review this change before I save it.",
        conversation_id: "readable-approval",
        mode: "live",
        actions: [],
        approval: {
          id: "pending-task",
          summary: "Add “Go swimming” to your tasks?",
          details: ["Priority: medium", "Category: Personal"],
        },
      },
    }),
  );
  await page.goto("/");
  await page
    .getByRole("button", { name: "Open Luma assistant", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Message Luma" })
    .fill("Add Go swimming");
  await page.getByRole("textbox", { name: "Message Luma" }).press("Enter");
  const card = page.locator(".approval");
  await expect(card.getByRole("heading")).toHaveText(
    "Add “Go swimming” to your tasks?",
  );
  await expect(card).toContainText("Priority: medium");
  await expect(card).toContainText("Category: Personal");
  await expect(card).not.toContainText("create_item");
  await expect(card).not.toContainText("{");
  await expect(
    card.getByRole("button", { name: "Approve", exact: true }),
  ).toBeEnabled();
  await expect(
    card.getByRole("button", { name: "Decline", exact: true }),
  ).toBeEnabled();
});
