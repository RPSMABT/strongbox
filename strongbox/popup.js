import { deriveKey, decryptJSON, b64 } from "./crypto.js";

const $ = (sel) => document.querySelector(sel);
const VIEWS = ["migrate", "list", "edit", "settings"];

const state = {
  entries: [],
  settings: { suggest: true, autosave: true, silent: false, neverSites: [] },
  host: "",
  editingId: null,
  isTab: new URLSearchParams(location.search).has("tab"),
};

/* ---------- small helpers ---------- */

function show(name) {
  for (const v of VIEWS) $("#view-" + v).hidden = v !== name;
  $("#bar-actions").hidden = name === "migrate";
}

let toastTimer;
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 3200);
}

const fail = (sel, msg) => ($(sel).textContent = msg);
const saveEntries = () => chrome.storage.local.set({ entries: state.entries });

// Same site-matching rules as content.js.
const SECOND_LEVEL = new Set([
  "co.uk", "org.uk", "ac.uk", "gov.uk", "com.au", "net.au", "org.au", "co.in", "net.in", "org.in",
  "co.jp", "co.nz", "com.np", "org.np", "edu.np", "gov.np", "net.np", "com.br", "com.cn", "com.sg",
  "com.my", "co.za", "com.mx", "com.tr", "co.kr",
]);
const SHARED = new Set([
  "github.io", "blogspot.com", "herokuapp.com", "netlify.app", "vercel.app", "pages.dev",
  "web.app", "firebaseapp.com", "workers.dev", "glitch.me",
]);

function baseDomain(host) {
  host = (host || "").replace(/^www\./, "").toLowerCase();
  if (!host || /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(":")) return host;
  const p = host.split(".");
  if (p.length <= 2) return host;
  const last2 = p.slice(-2).join(".");
  return SECOND_LEVEL.has(last2) || SHARED.has(last2) ? p.slice(-3).join(".") : last2;
}

function hostOf(u) {
  if (!u) return "";
  try {
    return new URL(/^[a-z]+:\/\//i.test(u) ? u : "https://" + u).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function matches(entry, host) {
  const h = hostOf(entry.url);
  return !!h && !!host && baseDomain(h) === baseDomain(host);
}

/* ---------- password generator and strength ---------- */

function randInt(max) {
  const limit = Math.floor(0x100000000 / max) * max;
  const a = new Uint32Array(1);
  do crypto.getRandomValues(a); while (a[0] >= limit);
  return a[0] % max;
}

function generate({ length, lower, upper, digits, symbols }) {
  const sets = [];
  if (lower) sets.push("abcdefghijkmnopqrstuvwxyz");
  if (upper) sets.push("ABCDEFGHJKLMNPQRSTUVWXYZ");
  if (digits) sets.push("23456789");
  if (symbols) sets.push("!@#$%^&*()-_=+[]{}?");
  if (!sets.length) sets.push("abcdefghijkmnopqrstuvwxyz");
  const all = sets.join("");
  const out = sets.map((s) => s[randInt(s.length)]);
  while (out.length < length) out.push(all[randInt(all.length)]);
  for (let i = out.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out.slice(0, length).join("");
}

function strength(pw) {
  let pool = 0;
  if (/[a-z]/.test(pw)) pool += 26;
  if (/[A-Z]/.test(pw)) pool += 26;
  if (/\d/.test(pw)) pool += 10;
  if (/[^A-Za-z0-9]/.test(pw)) pool += 28;
  const bits = pw.length * Math.log2(Math.max(pool, 1));
  if (bits < 45) return { pct: 25, color: "#A8322B", label: "Weak" };
  if (bits < 65) return { pct: 55, color: "#B7791F", label: "Fair" };
  if (bits < 85) return { pct: 80, color: "#4F7A3A", label: "Good" };
  return { pct: 100, color: "#2F6B4F", label: "Strong" };
}

function paintMeter(pw) {
  const bar = $("#f-meter");
  const label = $("#f-meter-label");
  if (!pw) {
    bar.style.width = "0";
    label.textContent = "";
    return;
  }
  const s = strength(pw);
  bar.style.width = s.pct + "%";
  bar.style.background = s.color;
  label.textContent = "Strength: " + s.label;
}

/* ---------- startup ---------- */

async function init() {
  document.body.classList.toggle("tab", state.isTab);
  $("#btn-expand").hidden = state.isTab;
  $("#import-area").hidden = !state.isTab;
  $("#import-popup-note").hidden = state.isTab;

  const d = await chrome.storage.local.get(["entries", "vault", "settings"]);
  if (d.settings) state.settings = { ...state.settings, ...d.settings };
  paintSettings();

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = tab && tab.url;
  state.host = /^https?:/i.test(url || "") ? new URL(url).hostname.replace(/^www\./, "") : "";

  if (Array.isArray(d.entries)) {
    state.entries = d.entries;
  } else if (d.vault) {
    show("migrate");
    $("#mig-pw").focus();
    return;
  } else {
    await saveEntries();
  }
  if (location.hash === "#settings") show("settings");
  else showList();
}

/* ---------- one-time migration from the encrypted v1 vault ---------- */

$("#form-migrate").addEventListener("submit", async (e) => {
  e.preventDefault();
  fail("#mig-err", "");
  const btn = $("#mig-btn");
  btn.disabled = true;
  btn.textContent = "Moving…";
  try {
    const { vault } = await chrome.storage.local.get("vault");
    const key = await deriveKey($("#mig-pw").value, b64.dec(vault.salt), vault.iter);
    const data = await decryptJSON(key, vault.data);
    state.entries = Array.isArray(data.entries) ? data.entries : [];
    await saveEntries();
    await chrome.storage.local.remove("vault");
    await chrome.storage.session.clear();
    $("#mig-pw").value = "";
    showList();
    toast(`Moved ${state.entries.length} login${state.entries.length === 1 ? "" : "s"}.`);
  } catch {
    fail("#mig-err", "Wrong master password.");
  } finally {
    btn.disabled = false;
    btn.textContent = "Move logins";
  }
});

let freshArmed = false;
$("#btn-fresh").addEventListener("click", async (e) => {
  if (!freshArmed) {
    freshArmed = true;
    e.target.textContent = "Click again to delete the old vault";
    return;
  }
  state.entries = [];
  await saveEntries();
  await chrome.storage.local.remove("vault");
  showList();
});

/* ---------- login list ---------- */

function showList() {
  $("#search").value = "";
  renderList();
  show("list");
  $("#search").focus();
}

function groupHead(text) {
  const d = document.createElement("div");
  d.className = "group-head";
  d.textContent = text;
  return d;
}

function tileColor(name) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `hsl(${h} 30% 86%)`;
}

function rowEl(entry, isMatch) {
  const row = document.createElement("div");
  row.className = "row" + (isMatch ? " match" : "");

  const tile = document.createElement("span");
  tile.className = "tile";
  tile.textContent = (entry.name || "?").trim().charAt(0).toUpperCase() || "?";
  tile.style.background = tileColor(entry.name || "");
  tile.setAttribute("aria-hidden", "true");

  const main = document.createElement("button");
  main.type = "button";
  main.className = "row-main";
  main.setAttribute("aria-label", "Edit " + entry.name);
  const name = document.createElement("span");
  name.className = "name";
  name.textContent = entry.name;
  const sub = document.createElement("span");
  sub.className = "sub";
  sub.textContent = entry.username || hostOf(entry.url) || "No username";
  main.append(name, sub);
  main.addEventListener("click", () => openEdit(entry.id));

  const actions = document.createElement("div");
  actions.className = "row-actions";
  const mk = (label, aria, cls, fn) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.setAttribute("aria-label", aria + " for " + entry.name);
    if (cls) b.className = cls;
    b.addEventListener("click", fn);
    return b;
  };
  if (state.host) actions.append(mk("Fill", "Fill login", "fill", () => fillTab(entry)));
  if (entry.username) actions.append(mk("User", "Copy username", "", () => copy(entry.username, "Username", false)));
  actions.append(mk("Pass", "Copy password", "", () => copy(entry.password, "Password", true)));

  row.append(tile, main, actions);
  return row;
}

function renderList() {
  const q = $("#search").value.trim().toLowerCase();
  const root = $("#list");
  root.replaceChildren();

  const visible = state.entries
    .filter((e) => !q || [e.name, e.url, e.username].some((x) => (x || "").toLowerCase().includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name));

  if (!state.entries.length) {
    const d = document.createElement("div");
    d.className = "empty";
    d.append("No logins yet. Add your first one to get started.");
    const b = document.createElement("button");
    b.type = "button";
    b.className = "primary";
    b.textContent = "Add login";
    b.addEventListener("click", () => openEdit(null));
    d.append(document.createElement("br"), b);
    root.append(d);
    return;
  }
  if (!visible.length) {
    const d = document.createElement("div");
    d.className = "empty";
    d.textContent = `No logins match "${q}".`;
    root.append(d);
    return;
  }

  const here = state.host ? visible.filter((e) => matches(e, state.host)) : [];
  const rest = visible.filter((e) => !here.includes(e));
  if (here.length) {
    root.append(groupHead("On " + baseDomain(state.host)));
    here.forEach((e) => root.append(rowEl(e, true)));
    if (rest.length) root.append(groupHead("All other logins"));
  }
  rest.forEach((e) => root.append(rowEl(e, false)));
}

$("#search").addEventListener("input", renderList);
$("#btn-add").addEventListener("click", () => openEdit(null));

/* ---------- copy and autofill ---------- */

async function copy(text, label, sensitive) {
  try {
    await navigator.clipboard.writeText(text);
    if (sensitive) {
      chrome.alarms.create("clipclear", { delayInMinutes: 0.5 });
      toast(label + " copied. Clears in 30 seconds.");
    } else {
      toast(label + " copied.");
    }
  } catch {
    toast("Couldn't copy to the clipboard.");
  }
}

// Runs inside the page. Must be self-contained.
function fillForm(username, password) {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
  };
  const setValue = (el, value) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setter.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const inputs = [...document.querySelectorAll("input")].filter(visible);
  const pw = inputs.find((i) => i.type === "password");
  let user = null;
  if (pw) {
    for (let i = inputs.indexOf(pw) - 1; i >= 0; i--) {
      if (["text", "email", "tel"].includes((inputs[i].type || "text").toLowerCase())) {
        user = inputs[i];
        break;
      }
    }
  } else {
    user = inputs.find(
      (i) => ["text", "email"].includes(i.type) && /user|email|login|name|identifier/i.test(i.name + i.id + i.autocomplete)
    );
  }
  if (user && username) setValue(user, username);
  if (pw) setValue(pw, password);
  return { user: !!user, pw: !!pw };
}

async function fillTab(entry) {
  if (!matches(entry, state.host)) {
    const ok = confirm(
      `This login is saved for "${hostOf(entry.url) || "no website"}", but you're on ${state.host}.\n\nFill it anyway?`
    );
    if (!ok) return;
  }
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const [res] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: fillForm,
      args: [entry.username || "", entry.password],
    });
    if (res && res.result && res.result.pw) {
      window.close();
    } else if (res && res.result && res.result.user) {
      toast("Filled the username. The password box isn't on screen yet, so click it on the page to pick your login.");
    } else {
      toast("No login form found on this page.");
    }
  } catch {
    toast("Can't fill on this page.");
  }
}

/* ---------- add / edit ---------- */

let deleteArmed = false;

function openEdit(id) {
  state.editingId = id;
  const e = id
    ? state.entries.find((x) => x.id === id)
    : { name: baseDomain(state.host), url: state.host, username: "", password: "", notes: "" };
  $("#edit-title").textContent = id ? "Edit login" : "New login";
  $("#f-name").value = e.name;
  $("#f-url").value = e.url;
  $("#f-user").value = e.username;
  $("#f-pass").value = e.password;
  $("#f-pass").type = "password";
  $("#btn-reveal").textContent = "Show";
  $("#btn-reveal").setAttribute("aria-pressed", "false");
  $("#f-notes").value = e.notes;
  paintHistory(e);
  $("#btn-delete").hidden = !id;
  $("#btn-delete").textContent = "Delete login";
  deleteArmed = false;
  fail("#edit-err", "");
  paintMeter(e.password);
  show("edit");
  (id ? $("#f-pass") : $("#f-name")).focus();
}

$("#f-pass").addEventListener("input", (e) => paintMeter(e.target.value));

$("#btn-reveal").addEventListener("click", (e) => {
  const input = $("#f-pass");
  const showing = input.type === "text";
  input.type = showing ? "password" : "text";
  e.target.textContent = showing ? "Show" : "Hide";
  e.target.setAttribute("aria-pressed", String(!showing));
});

$("#btn-generate").addEventListener("click", () => {
  const pw = generate({
    length: +$("#gen-len").value,
    lower: $("#gen-lower").checked,
    upper: $("#gen-upper").checked,
    digits: $("#gen-digits").checked,
    symbols: $("#gen-symbols").checked,
  });
  $("#f-pass").value = pw;
  $("#f-pass").type = "text";
  $("#btn-reveal").textContent = "Hide";
  $("#btn-reveal").setAttribute("aria-pressed", "true");
  paintMeter(pw);
});
$("#gen-len").addEventListener("input", (e) => ($("#gen-len-out").textContent = e.target.value));

$("#form-edit").addEventListener("submit", async (e) => {
  e.preventDefault();
  const entry = {
    id: state.editingId || crypto.randomUUID(),
    name: $("#f-name").value.trim(),
    url: $("#f-url").value.trim(),
    username: $("#f-user").value.trim(),
    password: $("#f-pass").value,
    notes: $("#f-notes").value,
    updated: Date.now(),
  };
  if (!entry.name) return fail("#edit-err", "Give this login a name.");
  if (!entry.password) return fail("#edit-err", "Enter or generate a password.");
  const before = state.entries.find((x) => x.id === entry.id);
  if (before) {
    let hist = before.history || [];
    if (before.password !== entry.password) hist = [{ password: before.password, changed: Date.now() }, ...hist].slice(0, 5);
    if (hist.length) entry.history = hist;
  }
  const i = state.entries.findIndex((x) => x.id === entry.id);
  if (i >= 0) state.entries[i] = entry;
  else state.entries.push(entry);
  await saveEntries();
  showList();
  toast("Login saved.");
});

$("#btn-cancel").addEventListener("click", showList);

$("#btn-delete").addEventListener("click", async (e) => {
  if (!deleteArmed) {
    deleteArmed = true;
    e.target.textContent = "Click again to delete";
    return;
  }
  state.entries = state.entries.filter((x) => x.id !== state.editingId);
  await saveEntries();
  showList();
  toast("Login deleted.");
});

/* ---------- header buttons and settings ---------- */

$("#btn-settings").addEventListener("click", () => show("settings"));
$("#btn-back").addEventListener("click", showList);
$("#btn-expand").addEventListener("click", openFullPage);
$("#btn-open-import").addEventListener("click", openFullPage);

function openFullPage() {
  chrome.tabs.create({ url: chrome.runtime.getURL("popup.html?tab=1#settings") });
  window.close();
}

$("#set-suggest").addEventListener("change", async (e) => {
  state.settings.suggest = e.target.checked;
  await chrome.storage.local.set({ settings: state.settings });
  toast(e.target.checked ? "Suggestions on." : "Suggestions off.");
});

function paintSettings() {
  const s = state.settings;
  $("#set-suggest").checked = s.suggest !== false;
  $("#set-autosave").checked = s.autosave !== false;
  $("#set-silent").checked = s.silent === true;
  $("#set-silent").disabled = s.autosave === false;
  const never = Array.isArray(s.neverSites) ? s.neverSites : [];
  $("#never-note").hidden = $("#btn-clear-never").hidden = !never.length;
  $("#never-note").textContent = "Never asked on: " + never.join(", ");
}

$("#set-autosave").addEventListener("change", async (e) => {
  state.settings.autosave = e.target.checked;
  await chrome.storage.local.set({ settings: state.settings });
  paintSettings();
  toast(e.target.checked ? "Will notice new and changed passwords." : "Won't offer to save passwords.");
});

$("#set-silent").addEventListener("change", async (e) => {
  state.settings.silent = e.target.checked;
  await chrome.storage.local.set({ settings: state.settings });
  toast(e.target.checked ? "Saving without asking. You'll get an Undo notice." : "Will ask before saving.");
});

$("#btn-clear-never").addEventListener("click", async () => {
  state.settings.neverSites = [];
  await chrome.storage.local.set({ settings: state.settings });
  paintSettings();
  toast("Cleared.");
});

// Shows the passwords this login used before, so an automatic update can always be reversed.
function paintHistory(entry) {
  const hist = Array.isArray(entry.history) ? entry.history : [];
  const box = $("#history-box");
  const list = $("#history-list");
  list.replaceChildren();
  box.hidden = !hist.length;
  box.open = false;
  hist.forEach((h) => {
    const row = document.createElement("div");
    row.className = "hist";
    const when = document.createElement("span");
    when.className = "when";
    when.textContent = "Replaced " + new Date(h.changed).toLocaleDateString();
    const mkb = (label, fn) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "secondary";
      b.textContent = label;
      b.addEventListener("click", fn);
      return b;
    };
    row.append(
      when,
      mkb("Copy", () => copy(h.password, "Old password", true)),
      mkb("Use", () => {
        $("#f-pass").value = h.password;
        paintMeter(h.password);
        toast("Old password put in the field. Save the login to keep it.");
      })
    );
    list.append(row);
  });
}

// The page can save or update logins while the popup or full page is open: keep this view current.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.entries && Array.isArray(changes.entries.newValue)) {
    state.entries = changes.entries.newValue;
    if (!$("#view-list").hidden) renderList();
  }
  if (changes.settings && changes.settings.newValue) {
    state.settings = { ...state.settings, ...changes.settings.newValue };
    paintSettings();
  }
});

/* ---------- CSV export and import ---------- */

$("#btn-export").addEventListener("click", () => {
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = [
    "name,url,username,password,note",
    ...state.entries.map((e) => [e.name, e.url, e.username, e.password, e.notes].map(esc).join(",")),
  ];
  const blob = new Blob([lines.join("\r\n")], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `strongbox-logins-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast("Exported. The file holds plain-text passwords, so keep it safe or delete it.");
});

function parseCSV(text) {
  const rows = [];
  let row = [];
  let f = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') { f += '"'; i++; } else q = false;
      } else f += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(f); f = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else f += c;
  }
  if (f !== "" || row.length) { row.push(f); rows.push(row); }
  return rows;
}

async function importCSV(text) {
  const rows = parseCSV(text.replace(/^\uFEFF/, ""));
  if (rows.length < 2) return toast("No logins found in that file.");
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (...names) => head.findIndex((h) => names.includes(h));
  const iName = col("name", "title");
  const iUrl = col("url", "login_uri", "website", "web site");
  const iUser = col("username", "login_username", "user");
  const iPass = col("password", "login_password");
  const iNote = col("note", "notes");
  if (iPass < 0) return toast("Couldn't find a password column in that file.");

  let added = 0;
  for (const r of rows.slice(1)) {
    const password = r[iPass];
    if (!password) continue;
    const url = (iUrl >= 0 && r[iUrl]) || "";
    const username = (iUser >= 0 && r[iUser]) || "";
    const dup = state.entries.some(
      (e) => hostOf(e.url) === hostOf(url) && (e.username || "").toLowerCase() === username.toLowerCase() && e.password === password
    );
    if (dup) continue;
    state.entries.push({
      id: crypto.randomUUID(),
      name: (iName >= 0 && r[iName]) || hostOf(url) || "Untitled",
      url,
      username,
      password,
      notes: (iNote >= 0 && r[iNote]) || "",
      updated: Date.now(),
    });
    added++;
  }
  await saveEntries();
  toast(`Imported ${added} login${added === 1 ? "" : "s"}. Delete the CSV now: it holds plain-text passwords.`);
}

$("#imp-file").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (file) importCSV(await file.text());
});

init();
