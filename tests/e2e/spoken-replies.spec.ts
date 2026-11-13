import { test, expect, type Page } from "@playwright/test";

type AudioHarness = {
  starts: number;
  stops: number;
  closes: number;
  finish: () => void;
};
async function setup(page: Page) {
  await page.addInitScript(() => {
    let current: MockSource | null = null;
    const harness: AudioHarness = {
      starts: 0,
      stops: 0,
      closes: 0,
      finish: () => current?.onended?.(),
    };
    class MockSource {
      buffer: unknown;
      onended: (() => void) | null = null;
      connect() {}
      disconnect() {}
      start() {
        harness.starts++;
        current = this;
      }
      stop() {
        harness.stops++;
      }
    }
    class MockContext {
      state = "running";
      destination = {};
      resume() {
        return Promise.resolve();
      }
      close() {
        harness.closes++;
        this.state = "closed";
        return Promise.resolve();
      }
      decodeAudioData() {
        return Promise.resolve({ duration: 1 });
      }
      createBufferSource() {
        return new MockSource();
      }
    }
    class MockSpeech {
      lang = "";
      interimResults = false;
      continuous = false;
      onend: (() => void) | null = null;
      start() {}
      stop() {
        this.onend?.();
      }
      abort() {
        this.onend?.();
      }
    }
    Object.assign(window, {
      AudioContext: MockContext,
      SpeechRecognition: MockSpeech,
      audioHarness: harness,
    });
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Open Luma assistant", exact: true })
    .click();
}
async function starts(page: Page) {
  return page.evaluate(
    () =>
      (window as unknown as { audioHarness: AudioHarness }).audioHarness.starts,
  );
}
async function send(page: Page) {
  await page
    .getByRole("textbox", { name: "Message Luma" })
    .fill("Help me plan");
  await page.getByRole("button", { name: "Send message" }).click();
}

test("opt-in reads new replies and individual Listen can replay them", async ({
  page,
}) => {
  await setup(page);
  const spoken: string[] = [];
  await page.route("**/api/assistant/speech", (route) => {
    spoken.push(route.request().postDataJSON().text);
    return route.fulfill({ contentType: "audio/mpeg", body: "fixture-audio" });
  });
  await page.route("**/api/assistant/chat", (route) =>
    route.fulfill({
      json: {
        message: "Make room for a short walk.",
        mode: "demo",
        conversation_id: "spoken-test",
        actions: [],
      },
    }),
  );
  await expect(
    page.getByRole("button", { name: /Read replies aloud/ }),
  ).toHaveAttribute("aria-pressed", "false");
  expect(spoken).toHaveLength(0);
  await page.getByRole("button", { name: /Read replies aloud/ }).click();
  await send(page);
  await expect.poll(() => starts(page)).toBe(1);
  expect(spoken).toEqual(["Make room for a short walk."]);
  await page.getByRole("button", { name: "Stop reading reply" }).click();
  await page
    .getByRole("button", { name: "Read Luma’s reply aloud" })
    .last()
    .click();
  await expect.poll(() => starts(page)).toBe(2);
  expect(spoken).toHaveLength(2);
  await page.getByRole("button", { name: /Read replies aloud/ }).click();
  await expect(
    page.getByRole("button", { name: "Stop reading reply" }),
  ).toHaveCount(0);
});

test("stop cancels pending audio and never plays a late response", async ({
  page,
}) => {
  await setup(page);
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/assistant/speech", async (route) => {
    await wait;
    await route
      .fulfill({ contentType: "audio/mpeg", body: "fixture-audio" })
      .catch(() => {});
  });
  await page.getByRole("button", { name: "Read Luma’s reply aloud" }).click();
  await expect(
    page.getByRole("button", { name: "Stop reading reply" }),
  ).toContainText("Preparing");
  await page.getByRole("button", { name: "Stop reading reply" }).click();
  release();
  await page.waitForTimeout(100);
  expect(await starts(page)).toBe(0);
});

test("starting dictation stops playback while retaining the draft", async ({
  page,
}) => {
  await setup(page);
  await page.route("**/api/assistant/speech", (route) =>
    route.fulfill({ contentType: "audio/mpeg", body: "fixture-audio" }),
  );
  const draft = page.getByRole("textbox", { name: "Message Luma" });
  await draft.fill("Keep this thought");
  await page.getByRole("button", { name: "Read Luma’s reply aloud" }).click();
  await expect.poll(() => starts(page)).toBe(1);
  await page
    .getByRole("button", { name: "Start browser voice dictation" })
    .click();
  await expect(
    page.getByRole("button", { name: "Stop reading reply" }),
  ).toHaveCount(0);
  await expect(draft).toHaveValue("Keep this thought");
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { audioHarness: AudioHarness }).audioHarness
          .stops,
    ),
  ).toBe(1);
});

test("approval narration includes the proposed change without approving it", async ({
  page,
}) => {
  await setup(page);
  const spoken: string[] = [];
  let approvals = 0;
  await page.route("**/api/assistant/speech", (route) => {
    spoken.push(route.request().postDataJSON().text);
    return route.fulfill({ contentType: "audio/mpeg", body: "fixture-audio" });
  });
  await page.route("**/api/assistant/approve", (route) => {
    approvals++;
    return route.abort();
  });
  await page.route("**/api/assistant/chat", (route) =>
    route.fulfill({
      json: {
        message: "Review this change before I save it.",
        mode: "live",
        conversation_id: "spoken-approval",
        actions: [],
        approval: {
          id: "pending",
          summary: "Add “Go swimming” to your tasks?",
          details: ["Priority: medium"],
        },
      },
    }),
  );
  await page.getByRole("button", { name: /Read replies aloud/ }).click();
  await send(page);
  await expect.poll(() => starts(page)).toBe(1);
  expect(spoken[0]).toContain("Add “Go swimming” to your tasks?");
  expect(spoken[0]).toContain(
    "Please approve or decline this change in the chat.",
  );
  expect(approvals).toBe(0);
  await expect(
    page.getByRole("button", { name: "Approve", exact: true }),
  ).toBeVisible();
});

test("audio failure leaves text available and supports retry", async ({
  page,
}) => {
  await setup(page);
  let attempts = 0;
  await page.route("**/api/assistant/speech", (route) => {
    attempts++;
    return route.fulfill(
      attempts === 1
        ? {
            status: 502,
            json: { detail: "Audio unavailable; your written reply is safe." },
          }
        : { contentType: "audio/mpeg", body: "fixture-audio" },
    );
  });
  await page.getByRole("button", { name: "Read Luma’s reply aloud" }).click();
  await expect(page.getByRole("alert")).toContainText("written reply is safe");
  await expect(page.locator(".message.assistant")).toContainText(
    "Hi, I’m Luma",
  );
  await page.getByRole("button", { name: "Read Luma’s reply aloud" }).click();
  await expect.poll(() => starts(page)).toBe(1);
});

test("closing chat stops audio and releases its audio context", async ({
  page,
}) => {
  await setup(page);
  await page.route("**/api/assistant/speech", (route) =>
    route.fulfill({ contentType: "audio/mpeg", body: "fixture-audio" }),
  );
  await page.getByRole("button", { name: "Read Luma’s reply aloud" }).click();
  await expect.poll(() => starts(page)).toBe(1);
  await page.getByRole("button", { name: "Close assistant" }).click();
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { audioHarness: AudioHarness }).audioHarness
          .stops,
    ),
  ).toBe(1);
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { audioHarness: AudioHarness }).audioHarness
          .closes,
    ),
  ).toBe(1);
});

test("long replies play every segment in order without truncation", async ({
  page,
}) => {
  await setup(page);
  const message = "A little room for your day. ".repeat(150).trim();
  const spoken: string[] = [];
  await page.route("**/api/assistant/chat", (route) =>
    route.fulfill({
      json: {
        message,
        mode: "demo",
        conversation_id: "long-spoken-test",
        actions: [],
      },
    }),
  );
  await page.route("**/api/assistant/speech", (route) => {
    spoken.push(route.request().postDataJSON().text);
    return route.fulfill({ contentType: "audio/mpeg", body: "fixture-audio" });
  });
  await page.getByRole("button", { name: /Read replies aloud/ }).click();
  await send(page);
  for (let index = 1; index <= 3; index++) {
    await expect.poll(() => starts(page)).toBe(index);
    await page.evaluate(() =>
      (
        window as unknown as { audioHarness: AudioHarness }
      ).audioHarness.finish(),
    );
  }
  await expect(
    page.getByRole("button", { name: "Stop reading reply" }),
  ).toHaveCount(0);
  expect(spoken.join(" ")).toBe(message);
  expect(spoken.every((text) => text.length <= 1400)).toBe(true);
});
