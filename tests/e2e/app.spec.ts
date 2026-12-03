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
  await page.mouse.move(startX + 48, startY + 24, { steps: 5 });
  await page.mouse.up();
  await expect
    .poll(async () => {
      const data = await (await request.get("/api/state")).json();
      const note = data.stickers.find(
        (s: { id: string }) => s.id === noteBefore.id,
      );
      return { x: note.x, y: note.y };
    })
    .toEqual({ x: noteBefore.x + 64, y: noteBefore.y + 24 });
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
  const wish = page.locator(".wish-card").filter({
    has: page.getByRole("heading", {
      name: "E2E Secondhand cardigan",
      exact: true,
    }),
  });
  await wish.locator("summary").click();
  await expect(
    wish.getByText("Sample inspiration, not live offers.", { exact: false }),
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

test("four new notes remain accessible with formatting, shapes, sizing, and mobile placement", async ({
  page,
  request,
}) => {
  await navigate(page, "Thought board");
  const shapes = ["rectangle", "rounded", "circle", "ticket"];
  for (const [index, shape] of shapes.entries()) {
    await page
      .getByRole("button", { name: "Add note", exact: true })
      .first()
      .click();
    await page
      .getByLabel("Title", { exact: true })
      .fill(`E2E Small thought ${index + 1}`);
    const body = page.getByLabel("Your thoughts");
    await body.fill("remember this");
    await body.selectText();
    await page.getByRole("button", { name: "Bold", exact: true }).click();
    await expect(page.locator(".note-preview strong")).toHaveText(
      "remember this",
    );
    await page.getByLabel("Note shape", { exact: true }).selectOption(shape);
    await expect(page.locator(".note-preview .sticky")).toHaveAttribute(
      "data-note-shape",
      shape,
    );
    await expect(page.getByLabel("Note width (px)")).toHaveValue("180");
    await save(page);
  }
  await page.reload();
  const state = await (await request.get("/api/state")).json();
  const created = state.stickers.filter((s: { title: string }) =>
    s.title.startsWith("E2E Small thought"),
  );
  expect(created).toHaveLength(4);
  // The dashboard must render every saved note, not only the first three.
  await expect(page.locator(".board-preview .sticky")).toHaveCount(
    state.stickers.length,
  );
  await page.locator(".board-preview .board-viewport").scrollIntoViewIfNeeded();
  for (const n of created) {
    await page.getByLabel("Find a note", { exact: true }).selectOption(n.id);
    await expect(page.locator(`[data-note-id="${n.id}"]`)).toHaveCSS(
      "width",
      "180px",
    );
    await expect(
      page.getByRole("button", { name: `Edit note ${n.title}`, exact: true }),
    ).toBeInViewport();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await navigate(page, "Thought board");
  const target = created[0];
  await page.getByLabel("Find a note", { exact: true }).selectOption(target.id);
  const handle = page.getByRole("button", {
    name: `Move note ${target.title}; use arrow keys`,
    exact: true,
  });
  await handle.focus();
  await handle.press("ArrowDown");
  await expect
    .poll(
      async () =>
        (await (await request.get("/api/state")).json()).stickers.find(
          (s: { id: string }) => s.id === target.id,
        ).y,
    )
    .toBe(target.y + 16);
  await page.reload();
  await navigate(page, "Thought board");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await expect(page.locator(`[data-note-id="${target.id}"]`)).toHaveCSS(
    "position",
    "absolute",
  );
});

test("book cover text and paper colors preview exactly and persist", async ({
  page,
  request,
}) => {
  await navigate(page, "My bookshelf");
  await page.getByRole("button", { name: "Add book", exact: true }).click();
  await page
    .getByLabel("Book title", { exact: true })
    .fill("E2E A pink chapter");
  await page.getByLabel("Author", { exact: true }).fill("A. Reader");
  await page.getByLabel("Cover color", { exact: true }).fill("#442233");
  await page.getByLabel("Cover text color", { exact: true }).fill("#442233");
  await expect(page.locator(".cover-contrast")).toContainText("1.00");
  await page
    .getByRole("button", { name: "Use light text", exact: true })
    .click();
  await expect(
    page.getByLabel("Cover text color", { exact: true }),
  ).toHaveValue("#ffffff");
  await page.getByLabel("Cover text color", { exact: true }).fill("#fff0dd");
  const preview = page
    .getByRole("region", { name: "Book cover preview" })
    .locator(".book-cover");
  await expect(preview).toHaveCSS("background-color", "rgb(68, 34, 51)");
  await expect(preview.locator("strong")).toHaveCSS(
    "color",
    "rgb(255, 240, 221)",
  );
  await expect(preview.locator("strong")).toHaveText("E2E A pink chapter");
  await save(page);
  await page.reload();
  await navigate(page, "My bookshelf");
  await expect(
    page.locator(".book-cover").filter({ hasText: "E2E A pink chapter" }),
  ).toHaveCSS("color", "rgb(255, 240, 221)");
  const state = await (await request.get("/api/state")).json();
  expect(
    state.books.find(
      (b: { title: string }) => b.title === "E2E A pink chapter",
    ),
  ).toMatchObject({ color: "#442233", text_color: "#fff0dd" });
});

test("custom focus and break lengths persist; breaks never become focus sessions", async ({
  page,
  request,
}) => {
  const before = await (await request.get("/api/state")).json();
  const original = new Set(
    before.focus_sessions.map((s: { id: string }) => s.id),
  );
  await navigate(page, "Focus time");
  await page.getByLabel("Focus minutes", { exact: true }).fill("37");
  await page.getByLabel("Break minutes", { exact: true }).fill("7");
  await page.reload();
  await navigate(page, "Focus time");
  await expect(page.getByLabel("Focus minutes", { exact: true })).toHaveValue(
    "37",
  );
  await expect(page.getByLabel("Break minutes", { exact: true })).toHaveValue(
    "7",
  );
  await page.clock.install();
  await page.getByRole("button", { name: "Break", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Reset break timer", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Start break", exact: true }).click();
  await page.clock.fastForward(7 * 60 * 1000 + 1000);
  await expect(
    page.getByRole("status").filter({ hasText: "Break finished." }),
  ).toBeVisible();
  expect(
    (await (await request.get("/api/state")).json()).focus_sessions.length,
  ).toBe(before.focus_sessions.length);
  await page.getByRole("button", { name: "Focus", exact: true }).click();
  await page.getByLabel("Focus minutes", { exact: true }).fill("5");
  await page.getByRole("button", { name: "Start focus", exact: true }).click();
  await page.clock.fastForward(5 * 60 * 1000 + 1000);
  await expect(
    page.getByRole("status").filter({ hasText: "Focus saved." }),
  ).toBeVisible();
  const added = (
    await (await request.get("/api/state")).json()
  ).focus_sessions.filter((s: { id: string }) => !original.has(s.id));
  expect(added).toHaveLength(1);
  expect(added[0].duration).toBe(5);
  await request.delete(`/api/focus_sessions/${added[0].id}`);
});

test("independently started timers use distinct identities while resume keeps its identity", async ({
  page,
  context,
}) => {
  await navigate(page, "Focus time");
  const second = await context.newPage();
  await second.goto("/");
  await second.getByRole("heading", { name: "Your life, in bloom." }).waitFor();
  await navigate(second, "Focus time");
  await page.getByRole("button", { name: "Start focus", exact: true }).click();
  const id = await page.evaluate(
    () => JSON.parse(localStorage.getItem("luma.focus.v1")!).id,
  );
  await second
    .getByRole("button", { name: "Start focus", exact: true })
    .click();
  const other = await second.evaluate(
    () => JSON.parse(localStorage.getItem("luma.focus.v1")!).id,
  );
  expect(other).not.toBe(id);
  // Let at least one second elapse, then pause/resume the same session.
  await page.clock.install();
  await page.clock.fastForward(2000);
  await page.getByRole("button", { name: "Pause focus", exact: true }).click();
  await page.getByRole("button", { name: "Start focus", exact: true }).click();
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("luma.focus.v1")!).id,
    ),
  ).toBe(id);
  await second.close();
});

test("dashboard shows completed workouts against an editable weekly plan", async ({
  page,
  request,
}) => {
  const original = (await (await request.get("/api/state")).json()).profile;
  try {
    await page
      .getByRole("button", { name: "Edit weekly workout goal", exact: true })
      .click();
    await page.getByLabel("Weekly workout goal", { exact: true }).fill("4");
    await save(page);
    await page.reload();
    await expect(page.locator(".workout-goal-stat")).toContainText("/ 4");
    await expect(page.locator(".workout-goal-card")).not.toContainText(
      /waist|glutes|hips|minutes/i,
    );
    expect(
      (await (await request.get("/api/state")).json()).profile
        .weekly_workout_goal,
    ).toBe(4);
  } finally {
    await request.patch("/api/profile", { data: original });
  }
});

test("saved wishlist links and categories have separate relevant expandable picture finds", async ({
  page,
  request,
}) => {
  const items = [
    { title: "E2E Christmas tree", query: "christmas tree", index: 0 },
    { title: "E2E Xmas pillow", query: "xmas pillow", index: 1 },
  ];
  for (const item of items) {
    await navigate(page, "My wishlist");
    await page.getByRole("button", { name: "Add wish", exact: true }).click();
    await page.getByLabel("Item", { exact: true }).fill(item.title);
    await page.getByLabel("What should Luma look for?").fill(item.query);
    await page.getByLabel("Category", { exact: true }).fill("Seasonal home");
    await page
      .getByRole("textbox", { name: /^Saved link/ })
      .fill(`https://example.com/${item.index}`);
    await save(page);
  }
  await page.reload();
  await navigate(page, "My wishlist");
  await expect(
    page.getByRole("heading", { name: "Seasonal home", exact: true }),
  ).toBeVisible();
  const cards = items.map((item) =>
    page.locator(".wish-card").filter({
      has: page.getByRole("heading", { name: item.title, exact: true }),
    }),
  );
  await expect(page.locator(".wish-finds[open]")).toHaveCount(0);
  for (const [i, item] of items.entries()) {
    await expect(
      cards[i].getByRole("link", { name: "Revisit saved link" }),
    ).toHaveAttribute("href", `https://example.com/${item.index}`);
    await cards[i].locator("summary").click();
    await expect(
      cards[i].locator(`.sample-image[data-image-index="${item.index}"]`),
    ).toBeVisible();
    await expect(page.locator(".wish-finds[open]")).toHaveCount(1);
    await expect(
      cards[i].getByText("Looking for:", { exact: false }),
    ).toContainText(item.query);
    const state = await (await request.get("/api/state")).json();
    const wish = state.wishlist.find(
      (w: { title: string }) => w.title === item.title,
    );
    expect(wish.max_price).toBeNull();
    const finds = await (
      await request.get(`/api/shopping/recommendations?wish_id=${wish.id}`)
    ).json();
    expect(finds.length).toBeGreaterThan(0);
    expect(
      finds.every(
        (f: { wishlist_id: string; image_index: number; is_demo: boolean }) =>
          f.wishlist_id === wish.id &&
          f.image_index === item.index &&
          f.is_demo,
      ),
    ).toBe(true);
  }
});

test("a long circular note grows into a readable capsule without text escaping its paper", async ({
  page,
}) => {
  await navigate(page, "Thought board");
  await page
    .getByRole("button", { name: "Add note", exact: true })
    .first()
    .click();
  await page.getByLabel("Title", { exact: true }).fill("Tomorrow");
  await page
    .getByLabel("Your thoughts")
    .fill("Remember to breathe and take a short walk outside. ".repeat(8));
  await page.getByLabel("Note shape", { exact: true }).selectOption("circle");
  await page.getByLabel("Note width (px)").fill("140");
  await page.evaluate(() => document.fonts.ready);
  expect(
    await page.locator(".note-preview .sticky").evaluate((note) => {
      const box = note.getBoundingClientRect();
      const radius = parseFloat(getComputedStyle(note).borderTopLeftRadius);
      if (box.height <= box.width || radius > box.width / 2 + 0.1) return false;
      // Compare every visible glyph with the capsule's actual rounded endcaps.
      for (const content of note.querySelectorAll("h3,.note-content")) {
        const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
        let text: Node | null;
        while ((text = walker.nextNode())) {
          for (let i = 0; i < (text.textContent?.length ?? 0); i++) {
            if (!text.textContent![i].trim()) continue;
            const range = document.createRange();
            range.setStart(text, i);
            range.setEnd(text, i + 1);
            const r = range.getBoundingClientRect();
            const y = (r.top + r.bottom) / 2 - box.top;
            const offset =
              y < radius
                ? radius - y
                : y > box.height - radius
                  ? y - (box.height - radius)
                  : 0;
            const inset = offset
              ? radius -
                Math.sqrt(Math.max(0, radius * radius - offset * offset))
              : 0;
            if (
              r.left - box.left < inset - 1 ||
              box.right - r.right < inset - 1
            )
              return false;
          }
        }
      }
      return true;
    }),
  ).toBe(true);
  await page.keyboard.press("Escape");
});

test("fit all notes includes notes far below the initial canvas", async ({
  page,
  request,
}) => {
  const result = await request.post("/api/stickers", {
    data: {
      title: "E2E Far away idea",
      content: "Still here",
      x: 2400,
      y: 9500,
      width: 180,
      shape: "ticket",
    },
  });
  expect(result.ok()).toBe(true);
  const note = await result.json();
  await page.reload();
  await page.setViewportSize({ width: 390, height: 844 });
  await navigate(page, "Thought board");
  await page
    .getByRole("button", { name: "Fit all notes", exact: true })
    .click();
  await expect
    .poll(() =>
      page.locator(`[data-note-id="${note.id}"]`).evaluate((paper) => {
        const viewport = paper
          .closest(".board-viewport")!
          .getBoundingClientRect();
        const box = paper.getBoundingClientRect();
        return (
          box.left >= viewport.left &&
          box.right <= viewport.right &&
          box.top >= viewport.top &&
          box.bottom <= viewport.bottom
        );
      }),
    )
    .toBe(true);
});

test("sticker emojis insert at the selection, preview, persist, and cancel safely on mobile", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 320, height: 600 });
  await navigate(page, "Thought board");
  await page
    .getByRole("button", { name: "Add note", exact: true })
    .first()
    .click();
  await page.getByLabel("Title", { exact: true }).fill("E2E Emoji thought");
  const body = page.getByLabel("Your thoughts");
  await body.fill("Take a break today");
  await body.evaluate((element: HTMLTextAreaElement) => {
    element.focus();
    element.setSelectionRange(7, 12);
  });
  const picker = page.getByRole("button", { name: "Emojis", exact: true });
  await picker.click();
  await expect(picker).toHaveAttribute("aria-expanded", "true");
  const choices = page.getByRole("group", { name: "Choose an emoji" });
  await expect(choices.locator(".note-emoji-grid button")).toHaveCount(80);
  await choices.getByLabel("Search emojis").fill("coffee");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  const target = choices.getByRole("button", {
    name: "Insert hot beverage emoji",
  });
  const bounds = await target.boundingBox();
  expect(bounds!.width).toBeGreaterThanOrEqual(44);
  expect(bounds!.height).toBeGreaterThanOrEqual(44);
  await target.click();
  await expect(body).toHaveValue("Take a ☕️ today");
  await expect(body).toBeFocused();
  await expect(page.locator(".note-preview .note-content")).toHaveText(
    "Take a ☕️ today",
  );
  await picker.focus();
  await picker.press("Enter");
  await choices.getByLabel("Search emojis").fill("sparkles");
  await page
    .getByRole("button", { name: "Insert sparkles emoji", exact: true })
    .focus();
  await page.keyboard.press("Enter");
  await expect(body).toHaveValue("Take a ☕️✨️ today");
  await picker.click();
  await choices
    .getByLabel("Search emojis")
    .fill("smiling face with smiling eyes");
  await page
    .getByRole("button", {
      name: "Insert smiling face with smiling eyes emoji",
      exact: true,
    })
    .click();
  await body.press("!");
  await expect(body).toHaveValue("Take a ☕️✨️😊! today");
  await picker.click();
  await page.keyboard.press("Escape");
  await expect(picker).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("dialog")).toBeVisible();
  await save(page);
  const state = await (await request.get("/api/state")).json();
  const note = state.stickers.find(
    (item: { title: string }) => item.title === "E2E Emoji thought",
  );
  expect(note.content).toBe("Take a ☕️✨️😊! today");
  await page.reload();
  await navigate(page, "Thought board");
  await page.getByLabel("Find a note", { exact: true }).selectOption(note.id);
  await page
    .getByRole("button", { name: "Edit note E2E Emoji thought", exact: true })
    .click();
  await expect(body).toHaveValue("Take a ☕️✨️😊! today");
  await picker.click();
  await choices.getByLabel("Search emojis").fill("red heart");
  await page
    .getByRole("button", { name: "Insert red heart emoji", exact: true })
    .click();
  await page.getByRole("button", { name: "Close editor", exact: true }).click();
  const after = await (await request.get("/api/state")).json();
  expect(
    after.stickers.find((item: { id: string }) => item.id === note.id).content,
  ).toBe("Take a ☕️✨️😊! today");
});

test("full sticker emoji library supports categories, paging, search and skin tones", async ({
  page,
}) => {
  await navigate(page, "Thought board");
  await page
    .getByRole("button", { name: "Add note", exact: true })
    .first()
    .click();
  await page.getByLabel("Title", { exact: true }).fill("E2E Emoji library");
  const body = page.getByLabel("Your thoughts");
  await body.fill("Nice ");
  const toggle = page.getByRole("button", { name: "Emojis", exact: true });
  await toggle.click();
  const picker = page.getByRole("group", { name: "Choose an emoji" });
  await expect(picker.locator(".emoji-picker-count")).toContainText(
    /of 1,[0-9]{3} emojis/,
  );
  await picker.getByRole("button", { name: "Next emojis" }).click();
  await expect(picker.locator(".emoji-picker-count")).toContainText("81–160");
  await picker
    .getByRole("combobox", { name: "Category", exact: true })
    .selectOption("9");
  await picker.getByLabel("Search emojis").fill("Czechia");
  await expect(
    picker.getByRole("button", {
      name: "Insert flag: Czechia emoji",
      exact: true,
    }),
  ).toBeVisible();
  await picker.getByLabel("Search emojis").press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(body).toHaveValue("Nice ");
  await picker.getByLabel("Search emojis").fill("nothingmatchesxyz");
  await expect(picker.getByRole("status")).toContainText("No emojis found");
  await picker
    .getByRole("combobox", { name: "Category", exact: true })
    .selectOption("all");
  await picker.getByLabel("Search emojis").fill("thumbs up");
  await picker
    .getByRole("combobox", { name: "Category", exact: true })
    .selectOption("1");
  await picker
    .getByRole("combobox", { name: "Skin tone", exact: true })
    .selectOption("3");
  await picker
    .getByRole("button", {
      name: "Insert thumbs up: medium skin tone emoji",
      exact: true,
    })
    .click();
  await body.press("!");
  await expect(body).toHaveValue("Nice 👍🏽!");
  await toggle.click();
  await expect(
    picker.getByRole("combobox", { name: "Skin tone", exact: true }),
  ).toHaveValue("3");
  await expect(picker.getByLabel("Search emojis")).toHaveValue("thumbs up");
  await expect(
    picker.getByRole("combobox", { name: "Category", exact: true }),
  ).toHaveValue("1");
  await picker.getByLabel("Search emojis").fill("");
  await picker
    .getByRole("combobox", { name: "Category", exact: true })
    .selectOption("all");
  await picker
    .getByRole("combobox", { name: "Skin tone", exact: true })
    .selectOption("all");
  await expect(picker.locator(".emoji-picker-count")).toContainText(
    /of 3,[0-9]{3} emojis/,
  );
  await picker
    .getByLabel("Search emojis")
    .fill("handshake light skin tone dark skin tone");
  await picker
    .getByRole("button", {
      name: "Insert handshake: light skin tone, dark skin tone emoji",
      exact: true,
    })
    .click();
  await expect(body).toHaveValue("Nice 👍🏽!🫱🏻‍🫲🏿");
  await toggle.click();
  await picker
    .getByRole("combobox", { name: "Category", exact: true })
    .selectOption("1");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Close editor", exact: true }).click();
  await page
    .getByRole("button", { name: "Add note", exact: true })
    .first()
    .click();
  await toggle.click();
  await expect(picker.getByLabel("Search emojis")).toHaveValue("");
  await expect(
    picker.getByRole("combobox", { name: "Category", exact: true }),
  ).toHaveValue("all");
  await expect(
    picker.getByRole("combobox", { name: "Skin tone", exact: true }),
  ).toHaveValue("default");
  await page.getByRole("button", { name: "Close editor", exact: true }).click();
});

test("emoji data loads only on demand and can retry a failed local fetch", async ({
  page,
}) => {
  let fetches = 0;
  let unavailable = true;
  await page.route(/compact[^/]*\.json(?:\?.*)?$/, async (route) => {
    if (route.request().resourceType() !== "fetch") return route.continue();
    fetches++;
    if (unavailable) return route.fulfill({ status: 503, body: "Unavailable" });
    return route.continue();
  });
  await page.reload();
  await navigate(page, "Thought board");
  await page
    .getByRole("button", { name: "Add note", exact: true })
    .first()
    .click();
  expect(fetches).toBe(0);
  await page.getByRole("button", { name: "Emojis", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Couldn’t load emojis");
  unavailable = false;
  const failedFetches = fetches;
  await page.getByRole("button", { name: "Retry emojis" }).click();
  await expect(page.locator(".note-emoji-grid button")).toHaveCount(80);
  expect(fetches).toBeGreaterThan(failedFetches);
  await page.getByRole("button", { name: "Close editor", exact: true }).click();
});

test("reset emoji filters restores all choices without changing the note", async ({
  page,
}) => {
  await navigate(page, "Thought board");
  await page
    .getByRole("button", { name: "Add note", exact: true })
    .first()
    .click();
  const body = page.getByLabel("Your thoughts");
  await body.fill("Keep this draft");
  await page.getByRole("button", { name: "Emojis", exact: true }).click();
  const picker = page.getByRole("group", { name: "Choose an emoji" });
  const reset = picker.getByRole("button", { name: "Reset emoji filters" });
  await expect(reset).toHaveCount(0);
  await picker
    .getByRole("combobox", { name: "Category", exact: true })
    .selectOption("9");
  await picker
    .getByRole("combobox", { name: "Skin tone", exact: true })
    .selectOption("3");
  await picker.getByLabel("Search emojis").fill("nothingmatchesxyz");
  await expect(picker.getByRole("status")).toContainText("No emojis found");
  await reset.click();
  await expect(picker.getByLabel("Search emojis")).toBeFocused();
  await expect(picker.getByLabel("Search emojis")).toHaveValue("");
  await expect(
    picker.getByRole("combobox", { name: "Category", exact: true }),
  ).toHaveValue("all");
  await expect(
    picker.getByRole("combobox", { name: "Skin tone", exact: true }),
  ).toHaveValue("default");
  await expect(picker.getByRole("status")).toContainText("1–80 of");
  await expect(reset).toHaveCount(0);
  await expect(body).toHaveValue("Keep this draft");
  await picker
    .getByRole("combobox", { name: "Skin tone", exact: true })
    .selectOption("all");
  await picker.getByRole("button", { name: "Next emojis" }).click();
  await expect(picker.getByRole("status")).toContainText("81–160");
  await reset.click();
  await expect(picker.getByRole("status")).toContainText("1–80 of");
  await page.getByRole("button", { name: "Close editor", exact: true }).click();
});

test("editor save shortcuts respect validation, picker state and deletion confirmation", async ({
  page,
  request,
}) => {
  await navigate(page, "Thought board");
  await page
    .getByRole("button", { name: "Add note", exact: true })
    .first()
    .click();
  const title = page.getByLabel("Title", { exact: true });
  const body = page.getByLabel("Your thoughts");
  await title.fill("");
  await body.fill("First line");
  await body.press("Meta+Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(
    await title.evaluate(
      (input: HTMLInputElement) => input.validity.valueMissing,
    ),
  ).toBe(true);
  await title.fill("E2E Shortcut note");
  await body.press("End");
  await body.press("Enter");
  await body.pressSequentially("Second line");
  await expect(body).toHaveValue("First line\nSecond line");
  await page.getByRole("button", { name: "Emojis", exact: true }).click();
  await page.getByLabel("Search emojis").press("Meta+Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await body.press("Meta+Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const state = await (await request.get("/api/state")).json();
  const note = state.stickers.find(
    (item: { title: string }) => item.title === "E2E Shortcut note",
  );
  expect(note.content).toBe("First line\nSecond line");
  await page.getByLabel("Find a note", { exact: true }).selectOption(note.id);
  await page
    .getByRole("button", { name: "Edit note E2E Shortcut note", exact: true })
    .click();
  await body.fill("Updated with keyboard");
  await page.getByRole("button", { name: "Delete note", exact: true }).click();
  await body.press("Control+Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Keep it", exact: true }).click();
  await body.press("Control+Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const after = await (await request.get("/api/state")).json();
  expect(
    after.stickers.find((item: { id: string }) => item.id === note.id).content,
  ).toBe("Updated with keyboard");
});

test("task status filters expose the selected choice to assistive technology", async ({
  page,
}) => {
  await navigate(page, "Calendar & tasks");
  const filters = page.getByRole("group", { name: "Task status" });
  await expect(
    filters.getByRole("button", { name: "all", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  for (const name of ["open", "completed", "all"]) {
    await filters.getByRole("button", { name, exact: true }).click();
    await expect(filters.getByRole("button", { pressed: true })).toHaveCount(1);
    await expect(
      filters.getByRole("button", { name, exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
  }
});

test("task search ignores surrounding whitespace and explains unmatched queries", async ({
  page,
  request,
}) => {
  const response = await request.post("/api/tasks", {
    data: {
      title: "E2E Quiet morning walk",
      completed: false,
      priority: "medium",
      category: "Personal",
    },
  });
  expect(response.ok()).toBeTruthy();
  await page.reload();
  await navigate(page, "Calendar & tasks");
  const search = page.getByRole("searchbox", { name: "Search tasks" });
  await search.fill("  QUIET MORNING  ");
  await expect(
    page.getByRole("button", {
      name: "Edit task E2E Quiet morning walk",
      exact: true,
    }),
  ).toBeVisible();
  await search.fill("nothingmatchesxyz");
  await expect(
    page.getByText("No matching tasks. Try another search or task status."),
  ).toBeVisible();
  await search.fill("   ");
  await expect(
    page.getByRole("button", {
      name: "Edit task E2E Quiet morning walk",
      exact: true,
    }),
  ).toBeVisible();
});

test("timer duration errors identify invalid fields and recover after correction", async ({
  page,
}) => {
  await navigate(page, "Focus time");
  const focus = page.getByLabel("Focus minutes", { exact: true });
  const rest = page.getByLabel("Break minutes", { exact: true });
  const start = page.getByRole("button", { name: "Start focus", exact: true });
  for (const invalid of ["", "0", "241", "1.5"]) {
    await focus.fill(invalid);
    await expect(focus).toHaveAttribute("aria-invalid", "true");
    await expect(focus).toHaveAccessibleDescription(
      "Enter whole minutes from 1 to 240.",
    );
    await expect(rest).toHaveAttribute("aria-invalid", "false");
    await expect(start).toBeDisabled();
  }
  await focus.fill("25");
  await rest.fill("");
  await expect(rest).toHaveAttribute("aria-invalid", "true");
  await expect(rest).toHaveAccessibleDescription(
    "Enter whole minutes from 1 to 240.",
  );
  await rest.fill("5");
  await expect(start).toBeEnabled();
  await expect(focus).toHaveAttribute("aria-invalid", "false");
  await expect(rest).toHaveAttribute("aria-invalid", "false");
  await expect(page.getByRole("alert")).toHaveCount(0);
});

async function profilePhotoFile(page: Page, color = "#b67b93") {
  const data = await page.evaluate((fill) => {
    const canvas = document.createElement("canvas");
    canvas.width = 600;
    canvas.height = 400;
    const context = canvas.getContext("2d")!;
    context.fillStyle = fill;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#ffffff";
    context.fillRect(250, 150, 100, 100);
    return canvas.toDataURL("image/png").split(",")[1];
  }, color);
  return {
    name: "profile.png",
    mimeType: "image/png",
    buffer: Buffer.from(data, "base64"),
  };
}

test("profile photos preview, persist, replace and remove only when saved", async ({
  page,
  request,
}) => {
  const original = (await (await request.get("/api/state")).json()).profile;
  try {
    await page
      .getByRole("button", { name: "Open profile settings", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Edit profile", exact: true })
      .click();
    const input = page.getByLabel("Choose profile photo", { exact: true });
    const preview = page.locator(".profile-photo-editor img");
    const file = await profilePhotoFile(page);
    await input.setInputFiles(file);
    await expect(preview).toBeVisible();
    expect((await (await request.get("/api/state")).json()).profile.photo).toBe(
      original.photo,
    );
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    expect((await (await request.get("/api/state")).json()).profile.photo).toBe(
      original.photo,
    );
    await page
      .getByRole("button", { name: "Edit profile", exact: true })
      .click();
    await input.setInputFiles(file);
    await expect(preview).toBeVisible();
    await save(page);
    const savedPhoto = (await (await request.get("/api/state")).json()).profile
      .photo;
    expect(savedPhoto).toMatch(/^data:image\/jpeg;base64,/);
    expect(savedPhoto.length).toBeLessThanOrEqual(80000);
    await page.reload();
    await page
      .getByRole("button", { name: "Open profile settings", exact: true })
      .click();
    await expect(page.locator(".avatar .profile-photo")).toHaveCount(3);
    const avatarSizes = await page
      .locator(".avatar .profile-photo")
      .evaluateAll((images) =>
        images.map((image) => {
          const rect = image.getBoundingClientRect();
          return [rect.width, rect.height];
        }),
      );
    for (const [width, height] of avatarSizes)
      expect(Math.abs(width - height)).toBeLessThan(1);

    expect(
      await page
        .locator(".profile-detail img")
        .evaluate((image: HTMLImageElement) => [
          image.naturalWidth,
          image.naturalHeight,
        ]),
    ).toEqual([256, 256]);
    await page
      .getByRole("button", { name: "Edit profile", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Remove photo", exact: true })
      .click();
    await expect(preview).toHaveCount(0);
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(page.locator(".profile-detail img")).toHaveAttribute(
      "src",
      savedPhoto,
    );
    await page
      .getByRole("button", { name: "Edit profile", exact: true })
      .click();
    await input.setInputFiles(await profilePhotoFile(page, "#9ba69c"));
    await expect(preview).not.toHaveAttribute("src", savedPhoto);
    await save(page);
    const replaced = (await (await request.get("/api/state")).json()).profile
      .photo;
    expect(replaced).not.toBe(savedPhoto);
    await page
      .getByRole("button", { name: "Edit profile", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Remove photo", exact: true })
      .click();
    await save(page);
    await page.reload();
    await page
      .getByRole("button", { name: "Open profile settings", exact: true })
      .click();
    await expect(page.locator(".avatar .profile-photo")).toHaveCount(0);
    expect(
      (await (await request.get("/api/state")).json()).profile.photo,
    ).toBeNull();
  } finally {
    await request.patch("/api/profile", { data: original });
  }
});

test("invalid profile photo files leave the draft intact and allow another selection", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: "Open profile settings", exact: true })
    .click();
  await page.getByRole("button", { name: "Edit profile", exact: true }).click();
  await page.getByLabel("Your name", { exact: true }).fill("A draft name");
  const input = page.getByLabel("Choose profile photo", { exact: true });
  await input.setInputFiles(await profilePhotoFile(page));
  const preview = page.locator(".profile-photo-editor img");
  await expect(preview).toBeVisible();
  const photo = await preview.getAttribute("src");
  for (const [file, error] of [
    [
      {
        name: "active.svg",
        mimeType: "image/svg+xml",
        buffer: Buffer.from("<svg/>"),
      },
      "Choose a JPEG, PNG or WebP image.",
    ],
    [
      {
        name: "large.jpg",
        mimeType: "image/jpeg",
        buffer: Buffer.alloc(10 * 1024 * 1024 + 1),
      },
      "Choose an image smaller than 10 MB.",
    ],
    [
      {
        name: "broken.jpg",
        mimeType: "image/jpeg",
        buffer: Buffer.from("broken"),
      },
      "This image could not be opened. Try another photo.",
    ],
  ] as const) {
    await input.setInputFiles(file);
    await expect(page.getByRole("alert")).toContainText(error);
    await expect(preview).toHaveAttribute("src", photo!);
    await expect(page.getByLabel("Your name", { exact: true })).toHaveValue(
      "A draft name",
    );
    await expect(
      page.getByRole("button", { name: "Save changes", exact: true }),
    ).toBeEnabled();
  }
  await input.setInputFiles(await profilePhotoFile(page, "#9ba69c"));
  await expect(preview).not.toHaveAttribute("src", photo!);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
});

test("preparing a profile photo blocks saving and cannot affect a reopened editor", async ({
  page,
}) => {
  await page.evaluate(() => {
    const native = window.createImageBitmap.bind(window);
    window.createImageBitmap = ((source: ImageBitmapSource) =>
      new Promise<ImageBitmap>((resolve, reject) => {
        (window as Window & { finishPhoto?: () => Promise<void> }).finishPhoto =
          () => {
            return native(source).then(resolve, reject);
          };
      })) as typeof createImageBitmap;
  });
  let writes = 0;
  page.on("request", (request) => {
    if (
      new URL(request.url()).pathname === "/api/profile" &&
      request.method() === "PATCH"
    )
      writes++;
  });
  await page
    .getByRole("button", { name: "Open profile settings", exact: true })
    .click();
  await page.getByRole("button", { name: "Edit profile", exact: true }).click();
  const initialPreview = await page
    .locator(".profile-photo-editor img")
    .evaluateAll((images) => images[0]?.getAttribute("src") ?? null);
  await page
    .getByLabel("Choose profile photo", { exact: true })
    .setInputFiles(await profilePhotoFile(page));
  await expect(
    page.getByRole("status").filter({ hasText: "Preparing photo…" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Save changes", exact: true }),
  ).toBeDisabled();
  await page.getByLabel("Your name", { exact: true }).press("Meta+Enter");
  await expect(page.locator("dialog[open]")).toBeVisible();
  expect(writes).toBe(0);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("button", { name: "Edit profile", exact: true }).click();
  await page.evaluate(() =>
    (window as Window & { finishPhoto?: () => Promise<void> }).finishPhoto?.(),
  );
  await expect(
    page.getByRole("button", { name: "Save changes", exact: true }),
  ).toBeEnabled();
  if (initialPreview)
    await expect(page.locator(".profile-photo-editor img")).toHaveAttribute(
      "src",
      initialPreview,
    );
  else await expect(page.locator(".profile-photo-editor img")).toHaveCount(0);
  expect(writes).toBe(0);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
});

test("profile photo crop supports touch pinch and drag on a narrow short screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page
    .getByRole("button", { name: "Open profile settings", exact: true })
    .click();
  await page.getByRole("button", { name: "Edit profile", exact: true }).click();
  await page
    .getByLabel("Choose profile photo", { exact: true })
    .setInputFiles(await profilePhotoFile(page));
  const image = page.locator(".profile-photo-editor img");
  await expect(image).toBeVisible();
  const stage = page.getByRole("group", {
    name: "Photo crop preview",
    exact: true,
  });
  await stage.scrollIntoViewIfNeeded();
  const box = (await stage.boundingBox())!;
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const scrollBefore = await page
    .locator("dialog")
    .evaluate((dialog) => dialog.scrollTop);
  const touch = await page.context().newCDPSession(page);
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [
      { x: center.x - 30, y: center.y, id: 1 },
      { x: center.x + 30, y: center.y, id: 2 },
    ],
  });
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [
      { x: center.x - 75, y: center.y, id: 1 },
      { x: center.x + 75, y: center.y, id: 2 },
    ],
  });
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeLessThan(220);
  expect(
    await image.evaluate((img: HTMLImageElement) => img.naturalWidth),
  ).toBeGreaterThan(110);
  expect(await page.evaluate(() => window.visualViewport!.scale)).toBe(1);
  expect(
    await page.locator("dialog").evaluate((dialog) => dialog.scrollTop),
  ).toBe(scrollBefore);
  const pinched = await image.getAttribute("src");
  // Removing the second point releases that finger while the first stays down.
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: center.x - 75, y: center.y, id: 1 }],
  });
  await expect(image).toHaveAttribute("src", pinched!);
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: center.x - 95, y: center.y + 20, id: 1 }],
  });
  await expect(image).not.toHaveAttribute("src", pinched!);
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  const afterHandoff = await image.getAttribute("src");

  await touch.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ ...center, id: 1 }],
  });
  await expect(image).toHaveAttribute("src", afterHandoff!);
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: center.x - 30, y: center.y + 20, id: 1 }],
  });
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await touch.detach();
  await expect(image).not.toHaveAttribute("src", pinched!);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  expect(
    await page
      .locator("dialog")
      .evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth),
  ).toBeTruthy();
  const widths = await page
    .locator(".editor .form-field input")
    .evaluateAll((fields) =>
      fields.map((field) => field.getBoundingClientRect().width),
    );
  expect(Math.min(...widths)).toBeGreaterThan(200);
  const saveButton = page.getByRole("button", {
    name: "Save changes",
    exact: true,
  });
  await saveButton.scrollIntoViewIfNeeded();
  await expect(saveButton).toBeInViewport();
  await expect(saveButton).toBeEnabled();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
});

test("profile crop responds directly to keyboard, wheel and drag and saves the exact preview", async ({
  page,
  request,
}) => {
  const original = (await (await request.get("/api/state")).json()).profile;
  try {
    await page
      .getByRole("button", { name: "Open profile settings", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Edit profile", exact: true })
      .click();
    const data = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 600;
      canvas.height = 400;
      const context = canvas.getContext("2d")!;
      context.fillStyle = "#1933bb";
      context.fillRect(0, 0, 300, 400);
      context.fillStyle = "#dd4422";
      context.fillRect(300, 0, 300, 400);
      return canvas.toDataURL("image/png").split(",")[1];
    });
    await page
      .getByLabel("Choose profile photo", { exact: true })
      .setInputFiles({
        name: "crop.png",
        mimeType: "image/png",
        buffer: Buffer.from(data, "base64"),
      });
    const image = page.locator(".profile-photo-editor img");
    await expect(image).toBeVisible();
    const centered = await image.getAttribute("src");
    const stage = page.getByRole("group", {
      name: "Photo crop preview",
      exact: true,
    });
    await expect(stage).toBeFocused();
    await expect(page.getByRole("slider")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Reset crop", exact: true }),
    ).toHaveCount(0);
    for (let count = 0; count < 12; count++) await stage.press("=");
    async function centerPixel() {
      return image.evaluate(async (element: HTMLImageElement) => {
        await element.decode();
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1;
        const context = canvas.getContext("2d")!;
        context.drawImage(
          element,
          element.naturalWidth / 2,
          element.naturalHeight / 2,
          1,
          1,
          0,
          0,
          1,
          1,
        );
        return Array.from(context.getImageData(0, 0, 1, 1).data);
      });
    }
    for (let count = 0; count < 12; count++)
      await stage.press("Shift+ArrowRight");
    const left = await centerPixel();
    expect(left[2]).toBeGreaterThan(150);
    expect(left[0]).toBeLessThan(80);
    for (let count = 0; count < 24; count++)
      await stage.press("Shift+ArrowLeft");
    const right = await centerPixel();
    expect(right[0]).toBeGreaterThan(180);
    expect(right[2]).toBeLessThan(80);
    await stage.press("Home");
    await expect(image).toHaveAttribute("src", centered!);
    await stage.scrollIntoViewIfNeeded();
    const box = (await stage.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const scrollBefore = await page
      .locator("dialog")
      .evaluate((dialog) => dialog.scrollTop);
    await page.mouse.wheel(0, -600);
    await expect
      .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBe(133);
    expect(
      await page.locator("dialog").evaluate((dialog) => dialog.scrollTop),
    ).toBe(scrollBefore);
    const zoomed = await image.getAttribute("src");
    await page.mouse.down();
    await page.mouse.move(
      box.x + box.width / 2 + 60,
      box.y + box.height / 2 + 20,
      { steps: 4 },
    );
    await page.mouse.up();
    await expect(image).not.toHaveAttribute("src", zoomed!);
    expect((await (await request.get("/api/state")).json()).profile.photo).toBe(
      original.photo,
    );
    const chosen = await image.getAttribute("src");
    await expect(stage).toHaveCSS("background-image", `url("${chosen}")`);
    await page
      .getByRole("button", { name: "Done cropping", exact: true })
      .click();
    const adjust = page.getByRole("button", {
      name: "Adjust crop",
      exact: true,
    });
    await expect(adjust).toBeFocused();
    await expect(stage).toHaveCount(0);
    await adjust.click();
    await expect(stage).toBeFocused();
    await expect(image).toHaveAttribute("src", chosen!);
    await page
      .getByRole("button", { name: "Done cropping", exact: true })
      .click();
    await save(page);
    expect((await (await request.get("/api/state")).json()).profile.photo).toBe(
      chosen,
    );
    await page.reload();
    await page
      .getByRole("button", { name: "Open profile settings", exact: true })
      .click();
    await expect(page.locator(".profile-detail img")).toHaveAttribute(
      "src",
      chosen!,
    );
    await page
      .getByRole("button", { name: "Edit profile", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Adjust crop", exact: true })
      .click();
    await expect(stage).toBeVisible();
    await expect(
      page.getByText("To include more of the original photo, choose it again."),
    ).toBeVisible();
    await stage.press("=");
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    expect((await (await request.get("/api/state")).json()).profile.photo).toBe(
      chosen,
    );
  } finally {
    await request.patch("/api/profile", { data: original });
  }
});

test("trackpad pinch paths zoom the photo without scrolling or zooming the page", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: "Open profile settings", exact: true })
    .click();
  await page.getByRole("button", { name: "Edit profile", exact: true }).click();
  await page
    .getByLabel("Choose profile photo", { exact: true })
    .setInputFiles(await profilePhotoFile(page));
  const stage = page.getByRole("group", {
    name: "Photo crop preview",
    exact: true,
  });
  const image = page.locator(".profile-photo-editor img");
  await expect(stage).toBeVisible();
  await stage.scrollIntoViewIfNeeded();
  const viewportBefore = await page.evaluate(() => innerWidth);
  const scrollBefore = await page
    .locator("dialog")
    .evaluate((dialog) => dialog.scrollTop);
  const cancelled = await stage.evaluate((node) => {
    const box = node.getBoundingClientRect();
    return !node.dispatchEvent(
      new WheelEvent("wheel", {
        deltaY: -120,
        ctrlKey: true,
        clientX: box.x + box.width / 2,
        clientY: box.y + box.height / 2,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  expect(cancelled).toBeTruthy();
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(133);
  await stage.press("Home");
  const prevented = await stage.evaluate((node) => {
    const start = new Event("gesturestart", { cancelable: true });
    const change = Object.assign(
      new Event("gesturechange", { cancelable: true }),
      { scale: 2 },
    );
    const end = new Event("gestureend", { cancelable: true });
    return [
      !node.dispatchEvent(start),
      !node.dispatchEvent(change),
      !node.dispatchEvent(end),
    ];
  });
  expect(prevented).toEqual([true, true, true]);
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(200);
  expect(await page.evaluate(() => innerWidth)).toBe(viewportBefore);
  expect(
    await page.locator("dialog").evaluate((dialog) => dialog.scrollTop),
  ).toBe(scrollBefore);
  const dialog = page.locator("dialog");
  await dialog.evaluate((node) => {
    node.scrollTop = 0;
  });
  const box = (await dialog.boundingBox())!;
  await page.mouse.move(box.x + box.width - 18, box.y + box.height / 2);
  await page.mouse.wheel(0, 150);
  await expect
    .poll(() => dialog.evaluate((node) => node.scrollTop))
    .toBeGreaterThan(0);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
});
