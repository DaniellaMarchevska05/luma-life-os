export const DEFAULT_DOMAINS = [
  "instagram.com",
  "tiktok.com",
  "reddit.com",
  "youtube.com",
];

export function normalizeDomains(input) {
  if (!Array.isArray(input) || input.length > 100)
    throw new Error("Use up to 100 domains.");
  const domains = input
    .map((value) => String(value).trim().toLowerCase())
    .filter(Boolean);
  for (const domain of domains) {
    if (
      domain.length > 253 ||
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)
    ) {
      throw new Error(
        `Enter a domain such as youtube.com, without a path: ${domain}`,
      );
    }
  }
  return [...new Set(domains)];
}

export function blockRules(domains) {
  return normalizeDomains(domains).map((domain, index) => ({
    id: index + 1,
    priority: 1,
    action: { type: "block" },
    condition: { urlFilter: `||${domain}^`, resourceTypes: ["main_frame"] },
  }));
}

export function makeSession(minutes, now = Date.now()) {
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 180)
    throw new Error("Choose 1 to 180 minutes.");
  return {
    id: crypto.randomUUID(),
    startedAt: now,
    endsAt: now + minutes * 60_000,
    minutes,
  };
}

export function sessionRecord(session, now = Date.now(), reason = "finished") {
  const elapsed = Math.max(
    0,
    Math.min(now, session.endsAt) - session.startedAt,
  );
  return {
    id: session.id,
    started_at: new Date(session.startedAt).toISOString(),
    duration: Math.floor(elapsed / 60_000),
    completed: reason === "finished" && now >= session.endsAt,
  };
}

export function groupableTabs(tabs) {
  const groups = new Map();
  for (const tab of tabs) {
    if (tab.pinned || !Number.isInteger(tab.id)) continue;
    try {
      const url = new URL(tab.url);
      if (!["https:", "http:"].includes(url.protocol)) continue;
      const name = url.hostname.replace(/^www\./, "");
      groups.set(name, [...(groups.get(name) || []), tab.id]);
    } catch {
      /* Chrome internal tabs have no public URL. */
    }
  }
  return [...groups].filter(([, ids]) => ids.length > 1);
}
