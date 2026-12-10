# Strongbox

```markdown
# Strongbox

A lightweight, local-first Manifest V3 password manager extension for **Helium**, **Google Chrome**, and other Chromium-based browsers[cite: 2, 3, 9, 10].

Strongbox stores your saved logins locally in your browser profile without cloud sync or external dependencies, offering inline autofill, automatic login/password-change capture, password generation, password history, and CSV import/export[cite: 2, 3, 4, 5, 10].

---

## Features

- **Inline Autofill Dropdown:** Focus any username or password field to view saved logins for the current site's base domain (with second-level and shared hosting domain support)[cite: 3, 5]. Supports keyboard navigation (`ArrowUp`, `ArrowDown`, `Enter`, `Escape`, `Tab`) and multi-step sign-in flows where the password input appears after the username step[cite: 5].
- **Popup & Full-Page Manager:** Search logins, prioritize credentials matching the active tab, fill directly into the page, copy usernames or passwords, or expand into a full browser tab (`popup.html?tab=1`)[cite: 2, 3].
- **Clipboard Auto-Clear:** Passwords copied from the popup schedule a 30-second alarm and clear the clipboard via a temporary Manifest V3 offscreen document (`offscreen.html` / `offscreen.js`)[cite: 3, 4, 7, 8].
- **Smart Save & Update Detection:**
  - Watches form submissions, button clicks, and `Enter` key submits on web pages[cite: 5].
  - Compares captured credentials by domain and username—offering to save new logins or update existing ones without touching other accounts on the same site[cite: 5, 9].
  - Retains up to 5 previous passwords per entry so updates can be inspected, copied, or restored[cite: 2, 3, 4, 9].
  - Supports **Save and update without asking** (with an **Undo** action) and **Never for this site** exclusions[cite: 2, 3, 5].
- **Password Generator & Strength Meter:** Generates random passwords (`8`–`64` characters) using `crypto.getRandomValues` with toggles for lowercase, uppercase, digits, and symbols, paired with an entropy strength meter[cite: 2, 3].
- **CSV Import & Export:** Export logins to CSV or import CSV files from other browsers or password managers[cite: 2, 3].
- **v1.0 Vault Migration:** Includes one-time migration (`crypto.js` using PBKDF2-SHA256 and AES-256-GCM) if an older encrypted `vault` entry is present in local storage[cite: 3, 6].

---

## Installation

1. Clone or download this repository to a permanent folder on your computer[cite: 9]:
   ```bash
   git clone [https://github.com/RPSMABT/strongbox.git](https://github.com/RPSMABT/strongbox.git)

```

2. Open your browser's extensions page:
* **Helium:** `helium://extensions`


* **Chrome / Chromium:** `chrome://extensions`




3. Enable **Developer mode**.


4. Click **Load unpacked** and select the project folder containing `manifest.json`.


5. If upgrading from an older encrypted v1.0 vault, open the popup once and enter your old master password to migrate your entries.



---

## Project Structure

* `manifest.json` — Manifest V3 configuration, permissions, content scripts, and CSP


* `background.js` — Service worker handling clipboard auto-clear alarms, per-tab session state, serialized storage writes, and save/undo/never actions


* `content.js` — Content script providing closed Shadow DOM autofill menus, form capture, and save/update prompts


* `popup.html`, `popup.css`, `popup.js` — Popup and full-page management interface, password generator, settings, and CSV import/export


* `crypto.js` — Web Crypto PBKDF2 + AES-GCM helpers for migrating legacy v1.0 vaults


* `offscreen.html`, `offscreen.js` — Offscreen document used to overwrite the clipboard when clearing copied passwords


* `icons/` — Extension icons (`16.png`, `32.png`, `48.png`, `128.png`)



---

## Security Note

Strongbox v1.2 stores logins locally in `chrome.storage.local` without a master password lock so autofill works immediately. Anyone with access to your OS user account or browser profile can read stored credentials, and exported CSV files are plain text.

```

If you still want changes tailored to what is currently live on `[https://github.com/RPSMABT/strongbox](https://github.com/RPSMABT/strongbox)`, you can paste the repository file list or current `README.md` content here and I will update it to match.

<ElicitationsGroup message="Need adjustments for your live GitHub repo?">
  <Elicitation label="Add MIT license note" query="Update the Strongbox README to include an MIT License section."/>
  <Elicitation label="Match live repo files" query="I will paste my current GitHub repo file list so you can tailor the README."/>
  <Elicitation label="Keep it shorter" query="Make a compact, minimal version of this README for Strongbox."/>
</ElicitationsGroup>

```
