// Clears the clipboard 30 seconds after a password is copied from the popup.
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === "clipclear") await clearClipboard();
});

async function clearClipboard() {
  try {
    await chrome.offscreen.createDocument({
      url: "offscreen.html",
      reasons: ["CLIPBOARD"],
      justification: "Clear a copied password from the clipboard",
    });
  } catch (_) {
    /* already exists */
  }
  try {
    await chrome.runtime.sendMessage({ target: "offscreen", type: "clear-clipboard" });
  } finally {
    try { await chrome.offscreen.closeDocument(); } catch (_) {}
  }
}

/* ---------- save / update logins found by content.js ---------- */
// Pending sign-ins live in storage.session (memory only, cleared when the browser closes), one per tab.
const sessKey = (kind, tabId) => `${kind}:${tabId}`;

// One storage write at a time, so two tabs saving together can't overwrite each other.
let queue = Promise.resolve();
const serial = (fn) => {
  const run = queue.then(fn);
  queue = run.catch(() => {});
  return run;
};

chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (!msg || typeof msg.type !== "string" || !msg.type.startsWith("sb-")) return;
  const tabId = sender.tab ? sender.tab.id : null;
  handle(msg, tabId).then(respond, () => respond(null));
  return true;
});

chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.session.remove([sessKey("pending", tabId), sessKey("user", tabId)]);
});

async function handle(msg, tabId) {
  switch (msg.type) {
    case "sb-remember-user": {
      if (tabId != null && msg.user) await chrome.storage.session.set({ [sessKey("user", tabId)]: msg.user });
      return { ok: true };
    }
    case "sb-get-user": {
      const k = sessKey("user", tabId);
      const d = tabId != null ? await chrome.storage.session.get(k) : {};
      return { user: d[k] || null };
    }
    case "sb-capture": {
      if (tabId == null || !msg.pending) return { ok: false };
      await chrome.storage.session.set({ [sessKey("pending", tabId)]: msg.pending });
      // Ask the top frame to look again a few times: the login may take a moment to finish.
      [1500, 4000, 8000].forEach((ms, i) =>
        setTimeout(() => {
          chrome.tabs.sendMessage(tabId, { type: "sb-resolve", final: i === 2 }, { frameId: 0 }).catch(() => {});
        }, ms)
      );
      return { ok: true };
    }
    case "sb-peek-pending": {
      const k = sessKey("pending", tabId);
      const d = tabId != null ? await chrome.storage.session.get(k) : {};
      return { pending: d[k] || null };
    }
    case "sb-clear-pending": {
      if (tabId == null) return { removed: false };
      return serial(async () => {
        const k = sessKey("pending", tabId);
        const d = await chrome.storage.session.get(k);
        await chrome.storage.session.remove(k);
        return { removed: !!d[k] };
      });
    }
    case "sb-save":
      return serial(() => saveLogin(msg));
    case "sb-undo":
      return serial(() => undoSave(msg));
    case "sb-never":
      return serial(async () => {
        if (typeof msg.site !== "string" || !msg.site) return { ok: false };
        const { settings } = await chrome.storage.local.get("settings");
        const s = { ...(settings || {}) };
        s.neverSites = [...new Set([...(s.neverSites || []), msg.site])];
        await chrome.storage.local.set({ settings: s });
        return { ok: true };
      });
    default:
      return null;
  }
}

// Adds a new login, or changes the password of the login with msg.id. The old password goes into history.
async function saveLogin(msg) {
  const d = await chrome.storage.local.get(["entries", "vault"]);
  if (!Array.isArray(d.entries) && d.vault) return { ok: false, reason: "migrate" }; // old vault not moved yet
  const list = Array.isArray(d.entries) ? d.entries : [];
  const e = msg.entry || {};
  if (!e.password) return { ok: false };

  const cur = msg.id ? list.find((x) => x.id === msg.id) : null;
  if (cur) {
    const prev = cur.password;
    if (prev !== e.password) {
      cur.history = [{ password: prev, changed: Date.now() }, ...(cur.history || [])].slice(0, 5);
      cur.password = e.password;
      cur.updated = Date.now();
      await chrome.storage.local.set({ entries: list });
    }
    return { ok: true, kind: "update", id: cur.id, prev };
  }
  const entry = {
    id: crypto.randomUUID(),
    name: e.name || e.url || "Untitled",
    url: e.url || "",
    username: e.username || "",
    password: e.password,
    notes: "",
    updated: Date.now(),
  };
  list.push(entry);
  await chrome.storage.local.set({ entries: list });
  return { ok: true, kind: "add", id: entry.id };
}

async function undoSave(msg) {
  const { entries } = await chrome.storage.local.get("entries");
  let list = Array.isArray(entries) ? entries : [];
  if (msg.kind === "add") {
    list = list.filter((x) => x.id !== msg.id);
  } else {
    const cur = list.find((x) => x.id === msg.id);
    if (!cur || typeof msg.prev !== "string") return { ok: false };
    const h = cur.history || [];
    const j = h.findIndex((x) => x.password === msg.prev);
    if (j >= 0) h.splice(j, 1);
    cur.history = h;
    cur.password = msg.prev;
    cur.updated = Date.now();
  }
  await chrome.storage.local.set({ entries: list });
  return { ok: true };
}
