import {
  DEFAULT_DOMAINS,
  blockRules,
  makeSession,
  normalizeDomains,
  sessionRecord,
  groupableTabs,
} from "./focus.js";

// Serialize mutations: simultaneous popup messages and alarms must not race a start/stop.
let queue = Promise.resolve();
function serialized(fn) {
  const task = queue.then(fn);
  queue = task.catch(() => {});
  return task;
}
async function replaceRules(domains) {
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: existing.map((rule) => rule.id),
    addRules: blockRules(domains),
  });
}
async function stop(reason = "cancelled") {
  const { session, history = [] } = await chrome.storage.local.get([
    "session",
    "history",
  ]);
  await replaceRules([]);
  await chrome.alarms.clear("luma-focus");
  if (session && !history.some((record) => record.id === session.id)) {
    history.unshift(sessionRecord(session, Date.now(), reason));
  }
  await chrome.storage.local.set({
    session: null,
    history: history.slice(0, 365),
  });
  await chrome.action.setBadgeText({ text: "" });
}
async function reconcile() {
  const { session, domains = DEFAULT_DOMAINS } = await chrome.storage.local.get(
    ["session", "domains"],
  );
  if (!session) return replaceRules([]);
  if (Date.now() >= session.endsAt) return stop("finished");
  await replaceRules(domains);
  await chrome.alarms.create("luma-focus", { when: session.endsAt });
  await chrome.action.setBadgeText({ text: "ON" });
  await chrome.action.setBadgeBackgroundColor({ color: "#737f65" });
}
async function handle(message) {
  if (message.type === "status") {
    await reconcile();
    const state = await chrome.storage.local.get([
      "session",
      "history",
      "domains",
    ]);
    return {
      session: state.session || null,
      history: state.history || [],
      domains: state.domains || DEFAULT_DOMAINS,
    };
  }
  if (message.type === "start") {
    const { session: current } = await chrome.storage.local.get("session");
    if (current && current.endsAt > Date.now())
      throw new Error("A focus session is already running.");
    await reconcile();
    const domains = normalizeDomains(message.domains);
    const session = makeSession(message.minutes);
    await replaceRules(domains);
    await chrome.storage.local.set({ session, domains });
    await reconcile();
    return { session };
  }
  if (message.type === "stop") {
    await stop();
    return { ok: true };
  }
  if (message.type === "group") {
    const tabs = await chrome.tabs.query({ currentWindow: true });
    const groups = groupableTabs(tabs);
    for (const [title, tabIds] of groups) {
      const groupId = await chrome.tabs.group({ tabIds });
      await chrome.tabGroups.update(groupId, {
        title,
        color: "green",
        collapsed: false,
      });
    }
    return { groups: groups.length };
  }
  throw new Error("Unknown focus action.");
}
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Only packaged extension pages may command the blocker. No content scripts or external messages.
  if (
    sender.id !== chrome.runtime.id ||
    !sender.url?.startsWith(chrome.runtime.getURL(""))
  )
    return false;
  serialized(() => handle(message))
    .then((result) => sendResponse({ result }))
    .catch((error) => sendResponse({ error: error.message }));
  return true;
});
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "luma-focus") void serialized(reconcile);
});
chrome.runtime.onStartup.addListener(() => {
  void serialized(reconcile);
});
chrome.runtime.onInstalled.addListener(() => {
  void serialized(reconcile);
});
