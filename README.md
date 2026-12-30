# AI Chime

A browser extension that plays a sound when an AI chat finishes its answer, or presses the site's own read-aloud button instead. It works on ChatGPT, Claude, Gemini, Grok and DeepSeek, also when the chat is in a background tab.

## Install

Chromium browsers (Brave, Chrome, Edge, Helium), version 123 or newer:

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Press **Load unpacked** and choose this folder. Keep the folder: the browser loads the extension from it at every start.
3. Reload the chat tabs that were already open.

Firefox 142 or newer: open `about:debugging#/runtime/this-firefox`, press **Load Temporary Add-on** and choose `manifest.json`. Firefox removes it when it closes; a permanent install needs the extension signed by Mozilla. It passes Mozilla's `addons-linter` with no errors but has not been run in Firefox.

## Settings

Click the extension's icon: sound or read aloud, one of three sounds or your own file (up to 5 MB), volume. They are kept in the browser's local storage. If choosing a file closes the popup (Firefox), open the same page from the extension's options.

## When it stays silent

- You pressed Stop, or Escape within the last three seconds.
- You opened another conversation in the same tab before the answer ended.
- The site changed its page and the "still writing" sign is gone. All signs are in `sites.js`, one entry per site.

If read aloud is chosen and the last answer has no such button, the sound plays.

## What was checked (2026-12-30)

| Site | End of an answer | Read aloud |
| --- | --- | --- |
| ChatGPT | live page, signed out, tab in front and hidden; the signed-in page's sign was not seen | imitated page |
| Gemini | live page, signed out, tab in front and hidden | imitated page; opening the menu, live page |
| Claude, Grok, DeepSeek | imitated page; the signs were read in the sites' own scripts (all three ask for a login before answering) | imitated page |

On the live pages `sites.js` and `content.js` ran as they are, with the browser's extension API replaced by a stub. The whole extension ran on the imitated pages:

```
node test/e2e.mjs
```

It needs `CHROMIUM_PATH`, a Chromium that still accepts `--load-extension`, runs headless and muted, and takes about 35 seconds.
