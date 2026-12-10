chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.target !== "offscreen" || msg.type !== "clear-clipboard") return;
  const t = document.createElement("textarea");
  t.value = " ";
  document.body.appendChild(t);
  t.select();
  document.execCommand("copy");
  t.remove();
  sendResponse({ ok: true });
});
