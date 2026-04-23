# Shabdh — Word Intelligence (Chrome Extension)

A Manifest v3 Chrome Extension. Highlight any word on any webpage or in-browser PDF to see its **English definition**, **part of speech**, **synonyms**, **antonyms**, and **Hindi meaning** in a beautiful floating panel.

**Zero configuration. No API keys needed.**

---

## File Structure

```
lexis-word-extension/
├── manifest.json      MV3 manifest with host_permissions
├── background.js      Service worker — all API fetches live here
├── content.js         Selection detection, trigger UI, Shadow DOM panel
├── styles.css         Host element shell (UI is Shadow DOM isolated)
└── icons/
    ├── icon16.png
    ├── icon48.png
    └── icon128.png    (add your own or generate with any icon tool)
```

---

## Installation

1. Open **chrome://extensions**
2. Enable **Developer mode** (top-right)
3. Click **Load unpacked** → select this folder
4. Visit any webpage or PDF → highlight a word → click **Shabdh**

---

## APIs Used

### 1. Free Dictionary API (English)
- **URL:** `https://api.dictionaryapi.dev/api/v2/entries/en/{word}`
- **Provides:** Definitions, parts of speech, phonetics, synonyms, antonyms
- **Rate limit:** None published (open-source community API)
- **Key required:** No
- **Docs:** https://dictionaryapi.dev

### 2. MyMemory Translation API (Hindi)
- **URL:** `https://api.mymemory.translated.net/get?q={word}&langpair=en|hi`
- **Provides:** Hindi translation with alternates
- **Free tier:** 5,000 words/day (no key), 10,000/day with free registered email key
- **To add your key:** In `background.js → fetchHindi()`, append `&key=YOUR_KEY` to the URL
- **Docs:** https://mymemory.translated.net/doc/spec.php

---

## Why API Calls Go Through background.js

Content scripts run in the context of the host page and are subject to its
Content Security Policy, which can block cross-origin `fetch()` calls.

The background service worker has `host_permissions` for both API domains,
so it can fetch without CORS restrictions. The pattern:

```
content.js
  └─ chrome.runtime.sendMessage({ type: "SHABDH_LOOKUP", word })
         │
background.js
  ├─ fetch(dictionaryapi.dev)          ─┐
  └─ fetch(mymemory.translated.net)    ─┤ Promise.allSettled() [parallel]
         │                             ─┘
  └─ sendResponse({ dictionary, hindi, errors })
         │
content.js
  └─ renderResults() → Shadow DOM panel
```

Both fetches run **in parallel** via `Promise.allSettled()`. A failed Hindi
lookup does not block the English result, and vice versa.

---

## PDF Support

`"all_frames": true` in `manifest.json` injects `content.js` into all
sub-frames, including Chrome's built-in PDF viewer (pdf.js). The viewer
exposes a text selection layer that fires standard `mouseup` events —
Shabdh hooks into these automatically with no extra configuration.

---

## Keyboard Support

| Key      | Action                  |
|----------|-------------------------|
| `Esc`    | Close the panel         |
| `Tab`    | Navigate within panel   |
| `Shift+Tab` | Navigate backwards   |

---

## Customization

### Change translation language
In `background.js → fetchHindi()`, change the `langpair` parameter:
- French: `en%7Cfr`
- German: `en%7Cde`
- Spanish: `en%7Ces`
- Japanese: `en%7Cja`

Full list: https://mymemory.translated.net/doc/LMT_API.php

### Show more definitions
In `background.js → fetchDictionary()`:
- Change `.slice(0, 3)` on meanings for more parts of speech
- Change `.slice(0, 2)` on definitions for more definitions per POS

### Change the colour theme
All design tokens are CSS custom properties in the `:host {}` block inside
`getShadowCSS()` / `SHADOW_CSS` in `content.js`. Edit `--navy`, `--saffron`,
`--gold` etc. to retheme the entire UI.

### Restrict to single words only
In `content.js`, lower `MAX_SEL_LEN` (default 80) to ~25 to only match
single words and ignore phrase selections.
