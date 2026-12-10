// Shows a dropdown of saved logins for the current site when you focus a login field.
(() => {
  "use strict";
  if (window.__strongboxLoaded) return;
  window.__strongboxLoaded = true;

  /* ---------- site matching (same logic as the popup) ---------- */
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

  /* ---------- saved logins ---------- */
  let entries = [];
  let settings = {};
  let enabled = true;
  let loaded = null;

  function load() {
    loaded = chrome.storage.local.get(["entries", "settings"]).then((d) => {
      entries = Array.isArray(d.entries) ? d.entries : [];
      settings = d.settings && typeof d.settings === "object" ? d.settings : {};
      enabled = settings.suggest !== false;
    });
    return loaded;
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && (changes.entries || changes.settings)) load();
  });

  function candidates() {
    const here = location.hostname.replace(/^www\./, "").toLowerCase();
    const base = baseDomain(here);
    if (!base) return [];
    return entries
      .filter((e) => e.password && hostOf(e.url) && baseDomain(hostOf(e.url)) === base)
      .sort(
        (a, b) =>
          (hostOf(b.url) === here) - (hostOf(a.url) === here) ||
          (a.username || "").localeCompare(b.username || "")
      );
  }

  /* ---------- field detection ---------- */
  function isVisible(el) {
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    const s = getComputedStyle(el);
    return s.visibility !== "hidden" && s.display !== "none" && s.opacity !== "0";
  }

  const scopeOf = (el) => el.form || el.closest("form") || document;
  const visiblePw = (scope) =>
    [...scope.querySelectorAll("input[type=password]")].find(isVisible) ||
    [...document.querySelectorAll("input[type=password]")].find(isVisible) ||
    null;

  function isUserField(el) {
    const t = (el.type || "text").toLowerCase();
    if (!["text", "email", "tel"].includes(t) || el.readOnly || el.disabled) return false;
    const hint = [el.name, el.id, el.autocomplete, el.getAttribute("aria-label"), el.placeholder]
      .join(" ")
      .toLowerCase();
    const looksLogin = /user|email|login|account|identifier|signin|sign-in|uname|handle/.test(hint);
    if (/search|query|captcha|otp|coupon|zip|postal/.test(hint) && !looksLogin) return false;
    if (looksLogin) return true;
    return [...scopeOf(el).querySelectorAll("input[type=password]")].some(isVisible);
  }

  /* ---------- filling ---------- */
  function setValue(el, value) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setter.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  let waiter = null;
  function waitForPassword(entry) {
    clearInterval(waiter);
    const until = Date.now() + 30000;
    waiter = setInterval(() => {
      const pw = [...document.querySelectorAll("input[type=password]")].find(isVisible);
      if (pw) {
        clearInterval(waiter);
        hide();
        setValue(pw, entry.password);
      } else if (Date.now() > until) clearInterval(waiter);
    }, 300);
  }

  function fillLogin(entry, from) {
    const scope = scopeOf(from);
    const isPw = from.type === "password";
    const pw = isPw ? from : visiblePw(scope);
    let user = null;
    if (!isPw) user = from;
    else {
      const all = [...scope.querySelectorAll("input")].filter(isVisible);
      for (let i = all.indexOf(from) - 1; i >= 0; i--) {
        if (isUserField(all[i])) { user = all[i]; break; }
      }
    }
    if (user && entry.username) setValue(user, entry.username);
    if (pw) setValue(pw, entry.password);
    else waitForPassword(entry); // multi-step sign-in (e.g. Google): fill when the password box appears
  }

  /* ---------- dropdown UI ---------- */
  let host = null;
  let menu = null;
  let activeInput = null;
  let items = [];
  let sel = -1;

  const CSS = `
    :host { all: initial; }
    .menu { position: fixed; box-sizing: border-box; z-index: 2147483647; max-height: 280px; overflow-y: auto;
      background: #fff; color: #16222C; border: 1px solid #D3DADF; border-radius: 8px;
      box-shadow: 0 6px 24px rgba(22,34,44,.18); font: 13px/1.35 "Segoe UI", system-ui, sans-serif; }
    .menu[hidden] { display: none; }
    .head { padding: 6px 10px; font-size: 11.5px; color: #5B6B78; background: #F2F4F5; border-bottom: 1px solid #D3DADF; }
    .item { display: flex; align-items: center; gap: 8px; padding: 7px 10px; cursor: pointer; }
    .item.on { background: #F6EBD3; box-shadow: inset 3px 0 0 #946410; }
    .tile { flex: none; display: grid; place-items: center; width: 26px; height: 26px; border-radius: 7px; font-weight: 650; }
    .t { min-width: 0; }
    .u, .s { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .u { font-weight: 600; }
    .s { font-size: 12px; color: #5B6B78; }
  `;

  function ensureUI() {
    if (host) return;
    host = document.createElement("div");
    host.style.cssText = "all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647";
    const root = host.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = CSS;
    menu = document.createElement("div");
    menu.className = "menu";
    menu.setAttribute("role", "listbox");
    menu.hidden = true;
    menu.addEventListener("mousedown", (e) => e.preventDefault()); // keep focus in the page field
    root.append(style, menu);
    document.documentElement.appendChild(host);
  }

  function tileColor(name) {
    let h = 0;
    for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
    return `hsl(${h} 30% 86%)`;
  }

  function render() {
    menu.replaceChildren();
    const head = document.createElement("div");
    head.className = "head";
    head.textContent = "Saved logins for " + baseDomain(location.hostname);
    menu.append(head);
    items.forEach((entry, i) => {
      const row = document.createElement("div");
      row.className = "item";
      row.setAttribute("role", "option");
      const tile = document.createElement("span");
      tile.className = "tile";
      const label = (entry.username || entry.name || "?").trim();
      tile.textContent = label.charAt(0).toUpperCase() || "?";
      tile.style.background = tileColor(label);
      const t = document.createElement("div");
      t.className = "t";
      const u = document.createElement("div");
      u.className = "u";
      u.textContent = entry.username || entry.name;
      const s = document.createElement("div");
      s.className = "s";
      s.textContent = (entry.username ? entry.name + " · " : "") + hostOf(entry.url);
      t.append(u, s);
      row.append(tile, t);
      row.addEventListener("mousemove", () => { sel = i; mark(); });
      row.addEventListener("click", () => pick(entry));
      menu.append(row);
    });
    menu.hidden = false;
  }

  function mark() {
    [...menu.querySelectorAll(".item")].forEach((el, i) => el.classList.toggle("on", i === sel));
  }

  function position() {
    if (!activeInput || !menu || menu.hidden) return;
    const r = activeInput.getBoundingClientRect();
    if (!isVisible(activeInput) || r.bottom < 0 || r.top > innerHeight) return hide();
    const w = Math.max(r.width, 260);
    const h = menu.offsetHeight;
    let top = r.bottom + 4;
    if (top + h > innerHeight - 8 && r.top - 4 - h > 8) top = r.top - 4 - h;
    menu.style.width = w + "px";
    menu.style.left = Math.min(Math.max(8, r.left), Math.max(8, innerWidth - w - 8)) + "px";
    menu.style.top = top + "px";
  }

  function hide() {
    if (menu) menu.hidden = true;
    activeInput = null;
    sel = -1;
  }

  function pick(entry) {
    const input = activeInput;
    hide();
    if (input) fillLogin(entry, input);
  }

  async function showFor(input) {
    if (!(input instanceof HTMLInputElement)) return hide();
    const isPw = input.type === "password";
    if (!isPw && !isUserField(input)) return hide();
    if (!loaded) load();
    await loaded;
    if (!enabled || !isVisible(input)) return hide();
    let list = candidates();
    if (!isPw) {
      const q = input.value.trim().toLowerCase();
      if (q) list = list.filter((e) => (e.username || "").toLowerCase().includes(q));
    }
    if (!list.length) return hide();
    ensureUI();
    activeInput = input;
    items = list;
    sel = -1;
    render();
    position();
  }

  /* ---------- save / update detection ---------- */
  // Watches sign-in, sign-up and change-password forms. When the password differs from what is saved for
  // that site + username, it offers to save or update it (or does it straight away if "silent" is on).
  const isTop = window === window.top;
  const isWeb = /^https?:$/.test(location.protocol);
  const siteHost = () => location.hostname.replace(/^www\./, "").toLowerCase();

  function send(msg) {
    try {
      return chrome.runtime.sendMessage(msg).catch(() => null);
    } catch {
      return Promise.resolve(null); // extension was reloaded while this page stayed open
    }
  }

  // Username typed on an earlier step of a two-step sign-in (Google, Microsoft).
  let lastUser = null;
  function rememberUser(value) {
    value = (value || "").trim();
    if (!value) return;
    lastUser = { base: baseDomain(location.hostname), value, ts: Date.now() };
    send({ type: "sb-remember-user", user: lastUser });
  }
  const recentUser = () =>
    lastUser && lastUser.base === baseDomain(location.hostname) && Date.now() - lastUser.ts < 600000
      ? lastUser.value
      : "";

  function scopeFrom(node) {
    const f = node.form || (node.closest && node.closest("form"));
    if (f) return f;
    let n = node;
    for (let i = 0; i < 6 && n.parentElement; i++) {
      n = n.parentElement;
      if (n.querySelector("input[type=password]")) return n;
    }
    return null;
  }

  function findUsername(scope, pw) {
    const all = [...scope.querySelectorAll("input")].filter(isVisible);
    for (let i = all.indexOf(pw) - 1; i >= 0; i--) {
      if (isUserField(all[i]) && all[i].value.trim()) return all[i].value.trim();
    }
    const hidden = scope.querySelector("input[autocomplete~='username']"); // change-password pages often carry one
    return hidden && hidden.value ? hidden.value.trim() : "";
  }

  // Reads the form as it is at the moment of submit.
  function snapshot(scope) {
    const pws = [...scope.querySelectorAll("input[type=password]")].filter((x) => x.value && isVisible(x));
    if (!pws.length) return null;
    const ac = (x) => (x.autocomplete || "").toLowerCase();
    const v = pws.map((x) => x.value);
    let password = v[0];
    let old = "";
    let isChange = false;
    const fresh = pws.find((x) => ac(x).includes("new-password"));
    if (fresh) {
      password = fresh.value;
      const cur = pws.find((x) => x !== fresh && !ac(x).includes("new-password"));
      if (cur) { old = cur.value; isChange = true; }
    } else if (pws.length >= 3) {
      old = v[0];
      password = v[1] === v[2] ? v[1] : v[2];
      isChange = true;
    } else if (pws.length === 2 && v[0] !== v[1]) {
      old = v[0];
      password = v[1];
      isChange = true;
    }
    const username = findUsername(scope, pws[0]) || recentUser();
    return { username, password, old, isChange };
  }

  let lastCap = null;
  async function capture(scope) {
    if (!isWeb) return;
    const s = snapshot(scope);
    if (!s) return;
    const key = s.username + "\n" + s.password;
    if (lastCap && lastCap.key === key && Date.now() - lastCap.ts < 1500) return;
    lastCap = { key, ts: Date.now() };
    await (loaded || load());
    if (settings.autosave === false || (settings.neverSites || []).includes(baseDomain(location.hostname))) return;
    send({ type: "sb-capture", pending: { ...s, host: siteHost(), ts: Date.now() } });
  }

  // Compares a captured login with what is saved for the same site AND the same username.
  function evaluate(cap) {
    const b = baseDomain(cap.host);
    const site = entries.filter((e) => hostOf(e.url) && baseDomain(hostOf(e.url)) === b);
    const user = (cap.username || "").trim();
    let match = null;
    let choices = null;
    if (user) {
      match = site.find((e) => (e.username || "").trim().toLowerCase() === user.toLowerCase()) || null;
    } else {
      // No username on the page (typical for change-password forms): use the old password to find the login.
      const byOld = cap.old ? site.filter((e) => e.password === cap.old) : [];
      const pool = byOld.length ? byOld : cap.isChange ? site : site.filter((e) => !e.username);
      if (pool.length === 1) match = pool[0];
      else if (pool.length > 1) choices = pool;
    }
    if (match) return match.password === cap.password ? null : { kind: "update", entry: match };
    if (choices) return choices.some((e) => e.password === cap.password) ? null : { kind: "update", choices };
    if (!user && site.some((e) => e.password === cap.password)) return null;
    return { kind: "add" };
  }

  /* ---------- save / update prompt ---------- */
  let pHost = null;
  let pTimer = null;

  const PCSS = `
    :host { all: initial; }
    .card { position: fixed; top: 16px; right: 16px; width: 320px; max-width: calc(100vw - 32px); box-sizing: border-box;
      background: #fff; color: #16222C; border: 1px solid #D3DADF; border-radius: 10px; padding: 12px 14px;
      box-shadow: 0 8px 28px rgba(22,34,44,.22); font: 13px/1.4 "Segoe UI", system-ui, sans-serif; }
    .ttl { font-weight: 650; font-size: 14px; }
    .sub { color: #5B6B78; margin: 2px 0 10px; overflow-wrap: anywhere; }
    .who { font-weight: 600; color: #16222C; }
    select { width: 100%; box-sizing: border-box; margin: 0 0 10px; padding: 6px 8px; font: inherit; color: inherit;
      border: 1px solid #D3DADF; border-radius: 6px; background: #fff; }
    .row { display: flex; gap: 8px; align-items: center; margin-top: 8px; }
    .sub + .row, select + .row { margin-top: 0; }
    button { font: inherit; font-weight: 600; padding: 6px 12px; border-radius: 6px; cursor: pointer;
      border: 1px solid #D3DADF; background: #F2F4F5; color: #16222C; }
    button.p { background: #1D3A57; border-color: #1D3A57; color: #fff; }
    button.l { margin-left: auto; padding: 6px 2px; border: 0; background: none; color: #5B6B78;
      font-weight: 400; text-decoration: underline; }
  `;

  const mk = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  function closePrompt() {
    clearTimeout(pTimer);
    if (pHost) pHost.remove();
    pHost = null;
  }

  function openCard() {
    closePrompt();
    pHost = document.createElement("div");
    pHost.style.cssText = "all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647";
    const root = pHost.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = PCSS;
    const card = mk("div", "card");
    card.setAttribute("role", "alertdialog");
    card.setAttribute("aria-label", "Strongbox");
    root.append(style, card);
    document.documentElement.appendChild(pHost);
    return card;
  }

  function toast(text, undo) {
    const card = openCard();
    card.append(mk("div", "ttl", text));
    if (undo) {
      const row = mk("div", "row");
      const u = mk("button", "p", "Undo");
      u.addEventListener("click", () => { closePrompt(); undo(); });
      const x = mk("button", "", "Dismiss");
      x.addEventListener("click", closePrompt);
      row.append(u, x);
      card.append(row);
    }
    pTimer = setTimeout(closePrompt, undo ? 9000 : 2600);
  }

  async function commit(cap, d, target) {
    const site = baseDomain(cap.host);
    const res = await send({
      type: "sb-save",
      id: target ? target.id : null,
      entry: { name: site, url: cap.host, username: cap.username || "", password: cap.password },
    });
    if (!res || !res.ok) {
      toast("Couldn't save. Open Strongbox once, then try again.");
      return;
    }
    const who = (target && target.username) || cap.username || site;
    const text = (res.kind === "update" ? "Updated password for " : "Saved login for ") + who + " on " + site;
    toast(text, settings.silent === true ? () => send({ type: "sb-undo", kind: res.kind, id: res.id, prev: res.prev }) : null);
  }

  function showPrompt(cap, d) {
    const site = baseDomain(cap.host);
    const isUpdate = d.kind === "update";
    const card = openCard();
    card.append(mk("div", "ttl", isUpdate ? "Update saved password?" : "Save this login?"));
    const sub = mk("div", "sub");
    let pick = null;
    if (d.choices) {
      sub.append("Which " + site + " login did you just change?");
      pick = document.createElement("select");
      d.choices.forEach((e, i) => pick.append(new Option(e.username || e.name, String(i))));
    } else {
      const who = mk("span", "who", (d.entry ? d.entry.username : cap.username) || "no username");
      sub.append(isUpdate ? "A different password is saved for " : "New login for ", who, " on " + site + ".");
    }
    card.append(sub);
    if (pick) card.append(pick);
    const row = mk("div", "row");
    const go = mk("button", "p", isUpdate ? "Update" : "Save");
    const no = mk("button", "", "Not now");
    const never = mk("button", "l", "Never for this site");
    go.addEventListener("click", () => {
      const target = d.choices ? d.choices[+pick.value] : d.entry || null;
      closePrompt();
      commit(cap, d, target);
    });
    no.addEventListener("click", closePrompt);
    never.addEventListener("click", () => { closePrompt(); send({ type: "sb-never", site }); });
    row.append(go, no, never);
    card.append(row);
  }

  // Runs after a submit: right away on the same page, or on the next page after a redirect.
  async function resolvePending(final) {
    if (!isTop || !isWeb) return;
    const res = await send({ type: "sb-peek-pending" });
    const cap = res && res.pending;
    if (!cap) return;
    if (Date.now() - cap.ts > 120000) { send({ type: "sb-clear-pending" }); return; }
    const pws = [...document.querySelectorAll("input[type=password]")].filter(isVisible);
    if (cap.isChange) {
      // Password change: wait until the fields clear, but still offer it at the last check.
      if (pws.some((x) => x.value === cap.password) && !final) return;
    } else if (pws.length) {
      // Sign-in form still on screen: the login probably failed, so don't save it.
      if (final) send({ type: "sb-clear-pending" });
      return;
    }
    const claimed = await send({ type: "sb-clear-pending" });
    if (!claimed || !claimed.removed) return; // another check already took it
    await (loaded || load());
    const d = evaluate(cap);
    if (!d) return;
    if (settings.silent === true && !d.choices) commit(cap, d, d.entry || null);
    else showPrompt(cap, d);
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === "sb-resolve") resolvePending(!!msg.final);
  });

  /* ---------- events ---------- */
  document.addEventListener("focusin", (e) => showFor(e.target), true);
  document.addEventListener("click", (e) => {
    if (e.target instanceof HTMLInputElement && (!menu || menu.hidden)) showFor(e.target);
  }, true);
  document.addEventListener("input", (e) => {
    if (e.isTrusted && e.target === activeInput) showFor(e.target);
  }, true);
  document.addEventListener("focusout", (e) => {
    if (e.target === activeInput) {
      setTimeout(() => { if (document.activeElement !== activeInput) hide(); }, 120);
    }
  }, true);
  document.addEventListener("keydown", (e) => {
    if (!activeInput || !menu || menu.hidden || e.target !== activeInput) return;
    if (e.key === "ArrowDown") { e.preventDefault(); sel = (sel + 1) % items.length; mark(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); sel = (sel - 1 + items.length) % items.length; mark(); }
    else if (e.key === "Enter" && sel >= 0) { e.preventDefault(); e.stopPropagation(); pick(items[sel]); }
    else if (e.key === "Escape" || e.key === "Tab") hide();
  }, true);
  document.addEventListener("submit", (e) => { if (e.target instanceof HTMLFormElement) capture(e.target); }, true);
  document.addEventListener("click", (e) => {
    if (!e.isTrusted || !(e.target instanceof Element)) return;
    const b = e.target.closest("button, input[type=submit], input[type=button], input[type=image], [role=button], a");
    const s = b && scopeFrom(b);
    if (s) capture(s);
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.defaultPrevented || !e.isTrusted || !(e.target instanceof HTMLInputElement)) return;
    const s = scopeFrom(e.target);
    if (s) capture(s);
  }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && pHost) closePrompt(); }, true);
  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t instanceof HTMLInputElement && t.type !== "password" && isUserField(t) && t.value.trim()) rememberUser(t.value);
  }, true);
  addEventListener("scroll", position, true);
  addEventListener("resize", position);

  load().then(() => {
    if (document.activeElement instanceof HTMLInputElement) showFor(document.activeElement);
    if (isTop && isWeb && settings.autosave !== false) {
      send({ type: "sb-get-user" }).then((r) => { if (r && r.user && !lastUser) lastUser = r.user; });
      resolvePending(true); // a sign-in on the previous page may be waiting
    }
  });
})();
