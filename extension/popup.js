const byId = (id) => document.getElementById(id);
let state = { session: null, history: [], domains: [] };
async function command(message) {
  const response = await chrome.runtime.sendMessage(message);
  if (!response || response.error)
    throw new Error(
      response?.error || "The focus companion could not respond.",
    );
  return response.result;
}
function renderTimer() {
  const remaining = state.session
    ? Math.max(0, Math.ceil((state.session.endsAt - Date.now()) / 1000))
    : Number(byId("minutes").value) * 60;
  byId("timer").textContent = `${Math.floor(remaining / 60)
    .toString()
    .padStart(2, "0")}:${(remaining % 60).toString().padStart(2, "0")}`;
  if (state.session && remaining === 0) void refresh().catch(showError);
}
function render() {
  byId("focus-form").hidden = Boolean(state.session);
  byId("stop").hidden = !state.session;
  byId("description").textContent = state.session
    ? "A little less noise. A little more you."
    : "Settle in. Your distractions can wait.";
  byId("domains").value = state.domains.join("\n");
  const complete = state.history.filter((item) => item.completed);
  byId("history").textContent = complete.length
    ? `${complete.length} completed sessions · ${complete.reduce((sum, item) => sum + item.duration, 0)} mindful minutes`
    : "Your first session starts here.";
  renderTimer();
}
function showError(error) {
  byId("status").textContent = error.message;
}
async function refresh() {
  state = await command({ type: "status" });
  render();
}
async function busy(button, work) {
  button.disabled = true;
  byId("status").textContent = "";
  try {
    await work();
  } catch (error) {
    showError(error);
  } finally {
    button.disabled = false;
  }
}
byId("focus-form").addEventListener("submit", (event) => {
  event.preventDefault();
  void busy(byId("start"), async () => {
    await command({
      type: "start",
      minutes: Number(byId("minutes").value),
      domains: byId("domains").value.split("\n"),
    });
    await refresh();
  });
});
byId("stop").addEventListener(
  "click",
  () =>
    void busy(byId("stop"), async () => {
      await command({ type: "stop" });
      await refresh();
    }),
);
byId("group").addEventListener(
  "click",
  () =>
    void busy(byId("group"), async () => {
      const result = await command({ type: "group" });
      byId("status").textContent = result.groups
        ? `Organized ${result.groups} website groups.`
        : "No duplicate websites to group.";
    }),
);
byId("minutes").addEventListener("change", renderTimer);
byId("export").addEventListener("click", () => {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(state.history, null, 2)], {
      type: "application/json",
    }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "luma-focus-journal.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
void refresh().catch(showError);
setInterval(renderTimer, 1000);
