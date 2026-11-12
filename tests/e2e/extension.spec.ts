import { test, expect, chromium } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

test("Chrome companion loads, blocks only during focus, and persists journal", async () => {
  const profile = await mkdtemp(resolve(tmpdir(), "luma-extension-"));
  const extension = resolve("extension");
  const context = await chromium.launchPersistentContext(profile, {
    channel: "chromium",
    headless: true,
    args: [
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
    ],
  });
  try {
    let [worker] = context.serviceWorkers();
    worker ??= await context.waitForEvent("serviceworker");
    const extensionId = new URL(worker.url()).host;
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await expect(
      popup.getByRole("heading", { name: "One thing at a time." }),
    ).toBeVisible();
    await popup.getByLabel("Quiet these websites").fill("example.com");
    await popup.getByRole("button", { name: "Begin focus" }).click();
    await expect(
      popup.getByRole("button", { name: "End session" }),
    ).toBeVisible();
    const rules = await worker.evaluate(async () => {
      const chromeApi = (
        globalThis as unknown as {
          chrome: {
            declarativeNetRequest: {
              getDynamicRules: () => Promise<unknown[]>;
            };
          };
        }
      ).chrome;
      return chromeApi.declarativeNetRequest.getDynamicRules();
    });
    expect(rules).toHaveLength(1);
    const blockedPage = await context.newPage();
    const error = await blockedPage
      .goto("https://example.com")
      .catch((e: Error) => e.message);
    expect(error).toContain("ERR_BLOCKED_BY_CLIENT");
    await popup.reload();
    await expect(
      popup.getByRole("button", { name: "End session" }),
    ).toBeVisible();
    await popup.getByRole("button", { name: "End session" }).click();
    await expect(
      popup.getByRole("button", { name: "Begin focus" }),
    ).toBeVisible();
    const saved = await worker.evaluate(async () => {
      const chromeApi = (
        globalThis as unknown as {
          chrome: {
            storage: {
              local: {
                get: (
                  key: string,
                ) => Promise<{ history: { completed: boolean }[] }>;
              };
            };
            declarativeNetRequest: {
              getDynamicRules: () => Promise<unknown[]>;
            };
          };
        }
      ).chrome;
      return {
        rules: await chromeApi.declarativeNetRequest.getDynamicRules(),
        history: (await chromeApi.storage.local.get("history")).history,
      };
    });
    expect(saved.rules).toHaveLength(0);
    expect(saved.history).toHaveLength(1);
    expect(saved.history[0].completed).toBe(false);
    // Simulate waking after the persisted deadline: stale rules must be removed.
    await popup.getByRole("button", { name: "Begin focus" }).click();
    await expect(
      popup.getByRole("button", { name: "End session" }),
    ).toBeVisible();
    await worker.evaluate(async () => {
      const store = (
        globalThis as unknown as {
          chrome: {
            storage: {
              local: {
                get: (
                  key: string,
                ) => Promise<{ session: Record<string, unknown> }>;
                set: (data: unknown) => Promise<void>;
              };
            };
          };
        }
      ).chrome.storage.local;
      const { session } = await store.get("session");
      await store.set({
        session: {
          ...session,
          startedAt: Date.now() - 61_000,
          endsAt: Date.now() - 1,
        },
      });
    });
    await popup.reload();
    await expect(
      popup.getByRole("button", { name: "Begin focus" }),
    ).toBeVisible();
    await expect(
      popup.getByText("1 completed sessions · 1 mindful minutes"),
    ).toBeVisible();
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
});
