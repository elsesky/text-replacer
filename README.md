# Text Replacer

A Chrome & Firefox browser extension that replaces text on web pages based on configurable rules.

## Features

- **Text replacement** — Replace any text on a page with your configured substitution
- **Global rules** — Apply across all websites
- **Per-site rules** — Apply only to specific domains (auto-detected from current tab)
- **Port-aware** — `localhost:3000` and `localhost:8080` are treated as separate sites
- **Dynamic content** — Uses MutationObserver to catch AJAX-loaded and dynamically inserted content
- **HTML entities** — Supports matching `&nbsp;`, `&amp;`, etc. in source text
- **Delete mode** — Leave the "replace with" field empty to delete the matched text
- **Import / Export** — Share your rule sets as JSON
- **Per-rule toggle** — Enable/disable individual rules without deleting them

## Browser Support

| Browser | Manifest | Min Version | Package |
|---------|----------|-------------|---------|
| Chrome / Edge / Twinkstar | MV3 | Chrome 88+ | `.crx` / `.zip` |
| Firefox | MV3 | Firefox 115+ | `.xpi` |

## Installation

### Chrome / Edge

1. Download the latest `.zip` from [Releases](../../releases)
2. Unzip to a folder
3. Open `chrome://extensions` (or `edge://extensions`)
4. Enable **Developer mode** (top-right toggle)
5. Click **Load unpacked** and select the unzipped folder

### Firefox

1. Download the latest `.xpi` from [Releases](../../releases)
2. Open `about:debugging#/runtime/this-firefox`
3. Click **Load Temporary Add-on...**
4. Select the `.xpi` file

> **Note:** Temporary add-ons are removed when Firefox restarts. For permanent installation, use [sign-addon.mozilla.net](https://addons.mozilla.org/developers/submit) or the [WebExtension Signer Action](https://github.com/mozilla/webextension-signer-action).

## Usage

1. Click the extension icon in your toolbar
2. **Global Rules** tab — add rules that apply to every website
3. **Site Rules** tab — automatically shows the current site's domain; add rules specific to this site
4. Rules take effect immediately; no page reload needed

### Example Rules

| From | To | Effect |
|------|-----|--------|
| `Hello World` | `你好世界` | Replace English with Chinese |
| ` ` (space) | *(empty)* | Delete all spaces |
| `&nbsp;` | *(empty)* | Delete non-breaking spaces |
| `old.com` | `new.com` | Redirect text references |

## Project Structure

```
text-replacer/
├── shared/               # Code shared across browsers
│   ├── content.js        # Content script (text replacement engine)
│   └── popup/
│       ├── popup.html    # Popup UI
│       └── popup.js      # Popup logic (rule CRUD, import/export)
├── chrome/               # Chrome-specific
│   ├── manifest.json     # MV3 manifest
│   ├── background.js     # Service worker
│   └── icons/
├── firefox/              # Firefox-specific
│   ├── manifest.json     # MV3 manifest (with gecko.id)
│   ├── background.js     # Background script (no chrome.scripting)
│   └── icons/
├── build/
│   └── build.py          # Build script (assembles shared + browser dirs)
├── .github/
│   └── workflows/
│       └── build.yml     # CI: auto-build CRX + XPI on push/tag
├── LICENSE
└── README.md
```

## Development

### Prerequisites

- Python 3.10+ (for the build script)
- A Chromium-based browser (Chrome, Edge, or any Chromium fork) for CRX signing
- `cryptography` Python package (for key generation)

### Build

```bash
# Build Chrome extension (CRX + ZIP)
python build/build.py chrome

# Build Firefox extension (XPI)
python build/build.py firefox

# Build both
python build/build.py all
```

Output is placed in `dist/`.

### Local Testing

**Chrome:**
```bash
# Launch with the extension loaded
chrome.exe --load-extension=chrome/

# Or load unpacked from chrome://extensions
```

**Firefox:**
```
about:debugging#/runtime/this-firefox → Load Temporary Add-on → select firefox/manifest.json
```

## GitHub Actions

The repository includes a CI workflow (`.github/workflows/build.yml`) that:

1. Builds CRX and XPI on every push to `main` and on tag creation
2. Signs the CRX using a RSA key stored in GitHub Secrets (`CRX_SIGNING_KEY`)
3. Uploads artifacts to the release (for tags) or workflow run (for pushes)

### Setting Up GitHub Secrets

Before the CI can sign CRX files, you need to:

1. Generate a signing key:
   ```bash
   openssl genrsa -out crx_signing_key.pem 2048
   ```
2. Go to **Settings → Secrets and variables → Actions**
3. Add a new secret:
   - Name: `CRX_SIGNING_KEY`
   - Value: contents of `crx_signing_key.pem`

> **Warning:** Keep the signing key secret. If it leaks, extension updates will be rejected by Chrome.

## License

[MIT](LICENSE)
