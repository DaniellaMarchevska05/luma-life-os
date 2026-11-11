import { test, expect, type Page } from "@playwright/test";

async function navigate(page: Page, name: string) {
  const menu = page.getByRole("button", {
    name: "Open navigation",
    exact: true,
  });
  if (await menu.isVisible()) await menu.click();
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", {
      name: name === "Ask Luma" ? "Ask Luma AI" : name,
      exact: true,
    })
    .click();
}
async function save(page: Page) {
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
}
const prefix = "E2E ";
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Your life, in bloom." }),
  ).toBeVisible();
});
test.afterEach(async ({ request }) => {
  const response = await request.get("/api/state");
  if (!response.ok()) return;
  const state = await response.json();
  for (const collection of [
    "tasks",
    "events",
    "habits",
    "books",
    "workouts",
    "stickers",
    "wishlist",
  ]) {
    for (const item of state[collection] || []) {
      if (item.title?.startsWith(prefix))
        await request.delete(`/api/${collection}/${item.id}`);
    }
  }
});

test("task create, complete, reload, edit, and delete persists through API", async ({
  page,
  request,
}) => {
  await navigate(page, "Calendar & tasks");
  await page
    .getByRole("button", { name: "Add task", exact: true })
    .first()
    .click();
  await page.getByLabel("Task", { exact: true }).fill("E2E Read in the park");
  await page
    .getByRole("combobox", { name: "Priority", exact: true })
    .selectOption("high");
  await save(page);
  await page
    .getByRole("button", {
      name: "Complete task E2E Read in the park",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("button", {
      name: "Reopen task E2E Read in the park",
      exact: true,
    }),
  ).toBeVisible();
  await page.reload();
  await navigate(page, "Calendar & tasks");
  await page
    .getByRole("button", {
      name: "Edit task E2E Read in the park",
      exact: true,
    })
    .click();
  await page.getByLabel("Task", { exact: true }).fill("E2E Read by the river");
  await save(page);
  const state = await (await request.get("/api/state")).json();
  expect(
    state.tasks.find(
      (x: { title: string }) => x.title === "E2E Read by the river",
    ),
  ).toMatchObject({ completed: true, priority: "high" });
  await page
    .getByRole("button", {
      name: "Edit task E2E Read by the river",
      exact: true,
    })
    .click();
  await page.getByRole("button", { name: "Delete task", exact: true }).click();
  await page.getByRole("button", { name: "Yes, delete", exact: true }).click();
  await expect(
    page.getByRole("button", {
      name: "Edit task E2E Read by the river",
      exact: true,
    }),
  ).toHaveCount(0);
});

test("sticky note edits, dragging, and keyboard positioning survive reload", async ({
  page,
  request,
}) => {
  await navigate(page, "Thought board");
  await page
    .getByRole("button", { name: "Add note", exact: true })
    .first()
    .click();
  await page.getByLabel("Title", { exact: true }).fill("E2E Czech for today");
  await page
    .getByLabel("Your thoughts")
    .fill("**Děkuji** — thank you\n`mkdir` — create a folder");
  await page.getByLabel("Paper color").selectOption("lavender");
  await save(page);
  const handle = page.getByRole("button", {
    name: "Move note E2E Czech for today; use arrow keys",
  });
  await handle.focus();
  const before = await (await request.get("/api/state")).json();
  const noteBefore = before.stickers.find(
    (s: { title: string }) => s.title === "E2E Czech for today",
  );
  await handle.press("ArrowRight");
  await expect
    .poll(async () => {
      const data = await (await request.get("/api/state")).json();
      return data.stickers.find((s: { id: string }) => s.id === noteBefore.id)
        .x;
    })
    .toBe(noteBefore.x + 16);
  await expect(
    page.locator(`[data-note-id="${noteBefore.id}"]`),
  ).toHaveAttribute("aria-busy", "false");
  await handle.scrollIntoViewIfNeeded();
  const box = await handle.boundingBox();
  expect(box).not.toBeNull();
  const startX = box!.x + box!.width / 2;
  const startY = box!.y + box!.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + 48, startY - 24, { steps: 5 });
  await page.mouse.up();
  await expect
    .poll(async () => {
      const data = await (await request.get("/api/state")).json();
      const note = data.stickers.find(
        (s: { id: string }) => s.id === noteBefore.id,
      );
      return { x: note.x, y: note.y };
    })
    .toEqual({ x: noteBefore.x + 64, y: noteBefore.y - 24 });
  await page.reload();
  await navigate(page, "Thought board");
  await page
    .getByRole("button", { name: "Edit note E2E Czech for today" })
    .click();
  await expect(page.getByLabel("Your thoughts")).toHaveValue(
    "**Děkuji** — thank you\n`mkdir` — create a folder",
  );
  await expect(page.getByLabel("Paper color")).toHaveValue("lavender");
});

test("reading progress validates totals and is saved", async ({
  page,
  request,
}) => {
  await navigate(page, "My bookshelf");
  await page.getByRole("button", { name: "Add book", exact: true }).click();
  await page.getByLabel("Book title").fill("E2E A small good thing");
  await page.getByLabel("Author", { exact: true }).fill("Mira Bell");
  await page.getByLabel("Pages read").fill("221");
  await page.getByLabel("Total pages").fill("220");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Pages read cannot exceed",
  );
  await page.getByLabel("Pages read").fill("64");
  await save(page);
  const data = await (await request.get("/api/state")).json();
  expect(
    data.books.find(
      (b: { title: string }) => b.title === "E2E A small good thing",
    ),
  ).toMatchObject({ pages: 64, total_pages: 220 });
});

test("assistant takes actual actions and requires approval before deletion", async ({
  page,
  request,
}) => {
  await navigate(page, "Ask Luma");
  const input = page.getByRole("textbox", { name: "Message Luma" });
  await input.fill("add task: E2E Water the herbs");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByRole("log")).toContainText(
    "Added task: E2E Water the herbs",
  );
  await input.fill("delete task: E2E Water the herbs");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(
    page.getByRole("button", { name: "Approve", exact: true }),
  ).toBeVisible();
  let state = await (await request.get("/api/state")).json();
  expect(
    state.tasks.some(
      (t: { title: string }) => t.title === "E2E Water the herbs",
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(page.getByRole("log")).toContainText(
    "Deleted task: E2E Water the herbs",
  );
  state = await (await request.get("/api/state")).json();
  expect(
    state.tasks.some(
      (t: { title: string }) => t.title === "E2E Water the herbs",
    ),
  ).toBe(false);
});

test("focus timer survives reload without restarting the countdown", async ({
  page,
}) => {
  await navigate(page, "Focus time");
  await page.getByRole("button", { name: "Start focus", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Pause focus", exact: true }),
  ).toBeVisible();
  const original = await page.evaluate(
    () => JSON.parse(localStorage.getItem("luma.focus.v1")!).endsAt,
  );
  await page.reload();
  await navigate(page, "Focus time");
  await expect(
    page.getByRole("button", { name: "Pause focus", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("luma.focus.v1")!).endsAt,
    ),
  ).toBe(original);
  await page.getByRole("button", { name: "Pause focus", exact: true }).click();
  await page.getByRole("button", { name: "Reset focus timer" }).click();
});

test("all screens remain reachable with no runtime errors", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  for (const name of [
    "Calendar & tasks",
    "Focus time",
    "My bookshelf",
    "Movement & body",
    "Little rituals",
    "Thought board",
    "My wishlist",
    "Ask Luma",
    "My day",
  ]) {
    await navigate(page, name);
    await expect(page.locator("main h1")).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      ),
    ).toBe(true);
  }
  expect(errors).toEqual([]);
});

for (const width of [390, 768, 1280, 1440]) {
  test(`responsive workspace at ${width}px supports navigation and editing`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await navigate(page, "Thought board");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      ),
    ).toBe(true);
    await page
      .getByRole("button", { name: "Add note", exact: true })
      .first()
      .click();
    await expect(page.getByLabel("Title", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    await page.screenshot({
      path: `artifacts/board-${width}.png`,
      fullPage: true,
    });
  });
}

test("a failed task write stays visibly incomplete and reports the failure", async ({
  page,
  request,
}) => {
  const created = await request.post("/api/tasks", {
    data: { title: "E2E Network interruption" },
  });
  const task = await created.json();
  await page.reload();
  await navigate(page, "Calendar & tasks");
  await page.route(`**/api/tasks/${task.id}`, (route) => route.abort("failed"));
  await page
    .getByRole("button", {
      name: "Complete task E2E Network interruption",
      exact: true,
    })
    .click();
  await expect(page.getByRole("alert")).toContainText("Cannot reach Luma");
  await expect(
    page.getByRole("button", {
      name: "Complete task E2E Network interruption",
      exact: true,
    }),
  ).toBeVisible();
  const data = await (await request.get("/api/state")).json();
  expect(
    data.tasks.find((t: { id: string }) => t.id === task.id).completed,
  ).toBe(false);
});

test("calendar creation validates time order and saves a scheduled event", async ({
  page,
  request,
}) => {
  await navigate(page, "Calendar & tasks");
  await page
    .getByRole("button", { name: "Add event", exact: true })
    .first()
    .click();
  await page.getByLabel("Event", { exact: true }).fill("E2E Tea with Klára");
  await page.getByLabel("Starts", { exact: true }).fill("2026-11-15T16:00");
  await page.getByLabel("Ends", { exact: true }).fill("2026-11-15T15:00");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("alert")).toContainText("end after");
  await page.getByLabel("Ends", { exact: true }).fill("2026-11-15T17:00");
  await save(page);
  await page.getByLabel("Calendar date").fill("2026-11-15");
  await expect(
    page.getByText("E2E Tea with Klára", { exact: true }),
  ).toBeVisible();
  const data = await (await request.get("/api/state")).json();
  expect(
    data.events.find(
      (event: { title: string }) => event.title === "E2E Tea with Klára",
    ).source,
  ).toBe("local");
});

test("habit check-in and workout are persisted", async ({ page, request }) => {
  await navigate(page, "Little rituals");
  await page.getByRole("button", { name: "Add ritual", exact: true }).click();
  await page.getByLabel("Habit", { exact: true }).fill("E2E Morning stretch");
  await save(page);
  const today = await page.evaluate(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  await page
    .getByRole("button", { name: `E2E Morning stretch ${today}`, exact: true })
    .click();
  await expect(
    page.getByRole("button", {
      name: `E2E Morning stretch ${today} completed`,
      exact: true,
    }),
  ).toBeVisible();
  await navigate(page, "Movement & body");
  await page.getByRole("button", { name: "Add workout", exact: true }).click();
  await page.getByLabel("Activity", { exact: true }).fill("E2E Pilates");
  await page.getByLabel("Duration (minutes)").fill("45");
  await save(page);
  const data = await (await request.get("/api/state")).json();
  expect(
    data.habits.find(
      (h: { title: string }) => h.title === "E2E Morning stretch",
    ).days,
  ).toContain(today);
  expect(
    data.workouts.find((w: { title: string }) => w.title === "E2E Pilates")
      .duration,
  ).toBe(45);
});

test("wishlist recommendations keep sample and external availability claims explicit", async ({
  page,
  request,
}) => {
  await navigate(page, "My wishlist");
  await page.getByRole("button", { name: "Add wish", exact: true }).click();
  await page
    .getByLabel("Item", { exact: true })
    .fill("E2E Secondhand cardigan");
  await page.getByLabel("What should Luma look for?").fill("wool cardigan");
  await page.getByLabel("Budget (EUR)").fill("48");
  await page.getByLabel("Category", { exact: true }).fill("Clothing");
  await save(page);
  await expect(
    page.getByText("Sample inspiration, not live offers.", { exact: false }),
  ).toBeVisible();
  const finds = await (
    await request.get("/api/shopping/recommendations")
  ).json();
  expect(finds.length).toBeGreaterThan(0);
  expect(finds.every((f: { is_demo: boolean }) => f.is_demo)).toBe(true);
});

test("a pending focus save remains retryable after reload and saves once", async ({
  page,
  request,
}) => {
  const before = await (await request.get("/api/state")).json();
  const previous = new Set(
    before.focus_sessions.map((s: { id: string }) => s.id),
  );
  await page.evaluate(() =>
    localStorage.setItem(
      "luma.focus.v1",
      JSON.stringify({
        id: crypto.randomUUID(),
        startedAt: new Date().toISOString(),
        duration: 25,
        remaining: 0,
        endsAt: null,
        pending: true,
      }),
    ),
  );
  await page.reload();
  await navigate(page, "Focus time");
  await page.getByRole("button", { name: "Retry save", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Retry save", exact: true }),
  ).toHaveCount(0);
  const after = await (await request.get("/api/state")).json();
  const added = after.focus_sessions.filter(
    (s: { id: string }) => !previous.has(s.id),
  );
  expect(added).toHaveLength(1);
  expect(added[0]).toMatchObject({ duration: 25, completed: true });
  for (const session of added)
    await request.delete(`/api/focus_sessions/${session.id}`);
});

test("long formatted notes remain fully on the board without colliding on creation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.evaluate(() => document.fonts.ready);
  await navigate(page, "Thought board");
  const titles = ["E2E " + "W".repeat(140), "E2E A second collected thought"];
  for (const [index, title] of titles.entries()) {
    await page
      .getByRole("button", { name: "Add note", exact: true })
      .first()
      .click();
    await page.getByLabel("Title", { exact: true }).fill(title);
    await page
      .getByLabel("Your thoughts")
      .fill(
        index === 0
          ? Array.from(
              { length: 22 },
              (_, i) =>
                `**Remember ${i + 1}** — _take your time_ and keep learning.`,
            ).join("\n")
          : "A little room for another thought.",
      );
    await save(page);
  }
  await page.reload();
  await navigate(page, "Thought board");
  await page.evaluate(() => document.fonts.ready);
  await expect
    .poll(async () =>
      page.evaluate((targetTitles) => {
        const board = document.querySelector(
          ".board-section:not(.compact) .sticky-board",
        )!;
        const bounds = board.getBoundingClientRect();
        const notes = [...board.querySelectorAll<HTMLElement>(".sticky")];
        const selected = notes.filter((note) =>
          targetTitles.includes(note.querySelector("h3")!.textContent!),
        );
        if (selected.length !== 2) return false;
        return selected.every((note) => {
          const rect = note.getBoundingClientRect();
          const contained =
            rect.left >= bounds.left &&
            rect.right <= bounds.right &&
            rect.top >= bounds.top &&
            rect.bottom <= bounds.bottom;
          const separated = notes
            .filter((other) => other !== note)
            .every((other) => {
              const r = other.getBoundingClientRect();
              return (
                rect.right <= r.left ||
                rect.left >= r.right ||
                rect.bottom <= r.top ||
                rect.top >= r.bottom
              );
            });
          return contained && separated;
        });
      }, titles),
    )
    .toBe(true);
});
