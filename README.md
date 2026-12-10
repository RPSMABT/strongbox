# 🔐 Strongbox

**A lightweight, local-first password manager for Chromium-based browsers.**

Strongbox is a Manifest V3 browser extension built for **Helium, Google Chrome, and other Chromium-based browsers**.

It stores saved credentials locally in your browser profile, without cloud synchronization, external accounts, or third-party dependencies. Strongbox provides inline autofill, automatic credential detection, password generation, password history, and CSV import/export in one lightweight extension.

---

## ✨ Features

### 🔑 Inline Autofill
- Displays saved login suggestions when focusing username or password fields.
- Matches credentials using the current website's base domain.
- Supports second-level domains and shared-hosting domains.
- Supports multi-step login flows where password fields appear after username submission.
- Keyboard navigation using `ArrowUp`, `ArrowDown`, `Enter`, `Escape`, and `Tab`.

### 🗂️ Password Management
- Search and manage saved credentials.
- Prioritize credentials matching the active browser tab.
- Fill credentials directly into website forms.
- Copy usernames and passwords from the extension popup.
- Expand the popup into a full-page manager using `popup.html?tab=1`.

### 🛡️ Smart Save & Update
- Detects login submissions through form submissions, button clicks, and Enter key interactions.
- Identifies credentials using website domain and username.
- Prompts to save new credentials or update existing ones.
- Keeps separate accounts on the same website independent.
- Retains up to **5 previous passwords per entry**.
- Inspect, copy, and restore previous passwords.
- Supports automatic saving and updating without confirmation.
- Includes an **Undo** action for automatic changes.
- Excludes websites using the **Never for this site** option.

### 📋 Clipboard Auto-Clear
- Schedules a 30-second alarm after copying passwords from the popup.
- Uses a temporary Manifest V3 offscreen document to overwrite the clipboard.
- Implemented through `offscreen.html` and `offscreen.js`.

### 🎲 Password Generator
- Generates random passwords between 8 and 64 characters.
- Configurable lowercase letters, uppercase letters, digits, and symbols.
- Uses the Web Crypto API (`crypto.getRandomValues`).
- Includes an entropy-based password strength meter.

### 📁 CSV Import & Export
- Export saved credentials to CSV.
- Import CSV files from other browsers and password managers.
- Simplifies transferring existing password collections.

### 🔄 Legacy Vault Migration
- Includes one-time migration support for older encrypted v1.0 vault entries.
- Uses PBKDF2-SHA256 for key derivation.
- Uses AES-256-GCM for authenticated encryption during migration.
- Implemented in `crypto.js`.

---

## 📥 Installation

Strongbox can be installed manually in Chromium-based browsers using Developer Mode.

### 1. Download Strongbox

Clone the repository:

```bash
git clone https://github.com/RPSMABT/strongbox.git
```

Alternatively, download the repository as a ZIP file and extract it to a permanent folder.

### 2. Open the Extensions Page

| Browser | Extensions Page |
|---|---|
| Helium | `helium://extensions` |
| Google Chrome | `chrome://extensions` |
| Chromium | `chrome://extensions` |

### 3. Enable Developer Mode

Enable **Developer mode** from the extensions page.

### 4. Load the Extension

1. Click **Load unpacked**.
2. Navigate to the downloaded Strongbox folder.
3. Select the folder containing `manifest.json`.
4. Strongbox should now appear in your installed extensions.

### 5. Legacy Vault Migration

If migrating from an older encrypted v1.0 vault:

1. Open the Strongbox popup.
2. Enter your previous master password when prompted.
3. Allow the migration process to complete.

---

## 📂 Project Structure

```text
strongbox/
│
├── manifest.json
│
├── background.js
├── content.js
│
├── popup.html
├── popup.css
├── popup.js
│
├── crypto.js
│
├── offscreen.html
├── offscreen.js
│
├── icons/
│   ├── 16.png
│   ├── 32.png
│   ├── 48.png
│   └── 128.png
│
├── LICENSE
└── README.md
```

### Core Components

| File | Description |
|---|---|
| `manifest.json` | Manifest V3 configuration, permissions, content scripts, and Content Security Policy. |
| `background.js` | Service worker responsible for clipboard alarms, per-tab session state, serialized storage writes, and save/undo/exclusion actions. |
| `content.js` | Handles inline autofill menus using a closed Shadow DOM, form capture, and save/update prompts. |
| `popup.html` | Extension popup interface. |
| `popup.css` | Popup and full-page manager styling. |
| `popup.js` | Credential management, password generation, settings, and CSV import/export. |
| `crypto.js` | PBKDF2 and AES-GCM utilities for legacy vault migration. |
| `offscreen.html` | Offscreen document used for clipboard operations. |
| `offscreen.js` | Clipboard overwrite functionality. |
| `icons/` | Extension icons in multiple sizes. |

---

## 🔒 Security & Privacy

Strongbox follows a local-first storage approach.

- Credentials are stored locally using `chrome.storage.local`.
- No cloud synchronization.
- No external credential servers.
- No third-party account registration.
- Password generation uses the browser's cryptographically secure random number generator.

### Important Security Notice

**Strongbox v1.2 does not encrypt currently stored credentials or require a master password to unlock the manager.**

Credentials are stored in `chrome.storage.local` so autofill can work immediately.

Anyone with access to your operating-system account or browser profile may be able to access stored credentials.

Additionally:
- Exported CSV files contain credentials in plain text.
- Clipboard auto-clear is best-effort and depends on browser and operating-system clipboard permissions.

Use Strongbox only on a browser profile and operating-system account you trust. Avoid exporting credentials on shared computers.

---

## 📜 License

Strongbox is licensed under the **MIT License**.

See the [`LICENSE`](LICENSE) file for the complete license text.

---

<p align="center">
  <strong>Strongbox</strong><br>
  Your passwords. Your browser. Your control.
</p>
