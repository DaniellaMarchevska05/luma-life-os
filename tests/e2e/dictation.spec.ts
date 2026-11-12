import { test, expect, type Page } from "@playwright/test";

type Harness = {
  emit: (parts: string[], index?: number) => void;
  end: (error?: string) => void;
  fail: (error: string) => void;
  late: (index: number, text: string) => void;
  state: () => {
    starts: number;
    stops: number;
    aborts: number;
    continuous: boolean;
    interim: boolean;
  };
};

async function installSpeech(page: Page) {
  await page.addInitScript(() => {
    type ResultEvent = { results: { transcript: string }[][] };
    const instances: MockSpeech[] = [];
    let stops = 0;
    let aborts = 0;
    class MockSpeech {
      lang = "";
      continuous = false;
      interimResults = false;
      onresult: ((event: ResultEvent) => void) | null = null;
      onerror: ((event: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      initialResult: ((event: ResultEvent) => void) | null = null;
      start() {
        instances.push(this);
        this.initialResult = this.onresult;
      }
      stop() {
        stops++;
        this.onend?.();
      }
      abort() {
        aborts++;
        this.onend?.();
      }
    }
    Object.assign(window, {
      SpeechRecognition: MockSpeech,
      speechHarness: {
        emit(parts: string[], index = instances.length - 1) {
          instances[index].onresult?.({
            results: parts.map((transcript) => [{ transcript }]),
          });
        },
        end(error?: string) {
          const speech = instances.at(-1)!;
          if (error) speech.onerror?.({ error });
          speech.onend?.();
        },
        fail(error: string) {
          instances.at(-1)!.onerror?.({ error });
        },
        late(index: number, text: string) {
          instances[index].initialResult?.({
            results: [[{ transcript: text }]],
          });
        },
        state() {
          return {
            starts: instances.length,
            stops,
            aborts,
            continuous: instances.at(-1)?.continuous ?? false,
            interim: instances.at(-1)?.interimResults ?? false,
          };
        },
      },
    });
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Open Luma assistant", exact: true })
    .click();
}
async function speech(
  page: Page,
  action: "emit" | "end" | "fail" | "late",
  value?: string[] | string,
) {
  await page.evaluate(
    ({ action, value }) => {
      const h = (window as unknown as { speechHarness: Harness }).speechHarness;
      if (action === "emit") h.emit(value as string[]);
      if (action === "end") h.end(value as string | undefined);
      if (action === "fail") h.fail(value as string);
      if (action === "late") h.late(0, value as string);
    },
    { action, value },
  );
}
async function state(page: Page) {
  return page.evaluate(() =>
    (window as unknown as { speechHarness: Harness }).speechHarness.state(),
  );
}

test("dictation continues across silence and appends revised speech to an existing draft", async ({
  page,
}) => {
  await installSpeech(page);
  const draft = page.getByRole("textbox", { name: "Message Luma" });
  await draft.fill("My plan:");
  await page
    .getByRole("button", { name: "Start browser voice dictation" })
    .click();
  expect(await state(page)).toMatchObject({
    continuous: true,
    interim: true,
    starts: 1,
  });
  await speech(page, "emit", ["Go swim"]);
  await expect(draft).toHaveValue("My plan: Go swim");
  await speech(page, "emit", ["Go swimming", "then read"]);
  await expect(draft).toHaveValue("My plan: Go swimming then read");
  await speech(page, "end", "no-speech");
  await expect.poll(async () => (await state(page)).starts).toBe(2);
  await expect(
    page.getByRole("button", { name: "Stop dictation" }),
  ).toHaveAttribute("aria-pressed", "true");
  await speech(page, "emit", ["after lunch"]);
  await expect(draft).toHaveValue("My plan: Go swimming then read after lunch");
});

test("stopping and restarting the microphone preserves the whole draft", async ({
  page,
}) => {
  await installSpeech(page);
  const draft = page.getByRole("textbox", { name: "Message Luma" });
  await page
    .getByRole("button", { name: "Start browser voice dictation" })
    .click();
  await speech(page, "emit", ["First thought"]);
  await page.getByRole("button", { name: "Stop dictation" }).click();
  await expect(draft).toHaveValue("First thought");
  await page.waitForTimeout(400);
  expect((await state(page)).starts).toBe(1);
  await page
    .getByRole("button", { name: "Start browser voice dictation" })
    .click();
  await speech(page, "emit", ["and another thought"]);
  await speech(page, "late", "stale old recording");
  await expect(draft).toHaveValue("First thought and another thought");
});

test("manual edits cancel dictation so late results cannot overwrite corrections", async ({
  page,
}) => {
  await installSpeech(page);
  const draft = page.getByRole("textbox", { name: "Message Luma" });
  await page
    .getByRole("button", { name: "Start browser voice dictation" })
    .click();
  await speech(page, "emit", ["Go running"]);
  await draft.fill("Go swimming instead");
  await speech(page, "late", "Go running");
  await expect(draft).toHaveValue("Go swimming instead");
  await expect(
    page.getByRole("button", { name: "Start browser voice dictation" }),
  ).toBeVisible();
  expect((await state(page)).aborts).toBe(1);
});

test("sending stops the microphone and ignores late transcript events", async ({
  page,
}) => {
  await installSpeech(page);
  let sent = "";
  await page.route("**/api/assistant/chat", (route) => {
    sent = route.request().postDataJSON().message;
    return route.fulfill({
      json: {
        message: "Received",
        conversation_id: "dictation-test",
        mode: "demo",
        actions: [],
      },
    });
  });
  await page
    .getByRole("button", { name: "Start browser voice dictation" })
    .click();
  await speech(page, "emit", ["My complete thought"]);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect.poll(() => sent).toBe("My complete thought");
  await speech(page, "late", "late words");
  await expect(page.getByRole("textbox", { name: "Message Luma" })).toHaveValue(
    "",
  );
  expect((await state(page)).aborts).toBe(1);
});

test("permission errors keep the draft and do not restart the microphone", async ({
  page,
}) => {
  await installSpeech(page);
  await page
    .getByRole("button", { name: "Start browser voice dictation" })
    .click();
  await speech(page, "emit", ["Keep these words"]);
  await speech(page, "fail", "not-allowed");
  await expect(page.locator(".voice-notice")).toContainText(
    "Your text is kept",
  );
  await expect(page.getByRole("textbox", { name: "Message Luma" })).toHaveValue(
    "Keep these words",
  );
  await page.waitForTimeout(400);
  expect((await state(page)).starts).toBe(1);
});

test("closing chat cancels a pending automatic restart", async ({ page }) => {
  await installSpeech(page);
  await page
    .getByRole("button", { name: "Start browser voice dictation" })
    .click();
  await speech(page, "end");
  await page.getByRole("button", { name: "Close assistant" }).click();
  await page.waitForTimeout(400);
  expect((await state(page)).starts).toBe(1);
});

test("failed send preserves a new draft typed while waiting", async ({
  page,
}) => {
  await installSpeech(page);
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/assistant/chat", async (route) => {
    await wait;
    await route.fulfill({
      status: 503,
      json: { detail: "Please retry shortly." },
    });
  });
  const draft = page.getByRole("textbox", { name: "Message Luma" });
  await draft.fill("First message");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(draft).toHaveValue("");
  await draft.fill("My next thought");
  release();
  await expect(page.getByRole("alert")).toContainText("Please retry");
  await expect(draft).toHaveValue("My next thought");
  await expect(page.locator(".message.user")).toContainText("First message");
});
