# AI Chime

A browser extension that plays a sound when an AI chat finishes its answer, presses the site's own read-aloud button, or does both. It works on ChatGPT, Claude, Gemini, Grok and DeepSeek, also when the chat is in a background tab.

## Install

Chromium browsers (Brave, Chrome, Edge, Helium), version 123 or newer:

1. Open `brave://extensions` (`chrome://extensions`) and turn on **Developer mode**. Leave it on: without it Chromium turns such extensions off.
2. Press **Load unpacked** and choose this folder. Keep the folder: the browser loads the extension from it at every start.

Chat tabs that are already open work at once.

Firefox 142 or newer: open `about:debugging#/runtime/this-firefox`, press **Load Temporary Add-on** and choose `manifest.json`. Firefox removes it when it closes; a permanent install needs the extension signed by Mozilla. It has not been run in Firefox.

## Settings

Click the extension's icon. Three switches: play a sound, read the answer aloud, and do so even when the chat is open in front of you (on by default). With the first two on, the sound plays and the voice follows. Below them are eight sounds, your own file (its first 8 seconds are kept, at the loudness of the built-in ones) and the volume. A click on a sound chooses and plays it. The settings are kept in the browser's local storage. If choosing a file closes the popup (Firefox), open the same page from the extension's options.

With read aloud alone, the sound plays when the new answer has no such button, when the answer failed, or when another chat is already being read.

## When it stays silent

- The third switch is off and you are looking at the chat.
- You pressed Stop, or Escape right before the end.
- You opened another conversation in the same tab before the answer ended.
- Another answer rang less than two seconds ago.
- The site changed its page and the "still writing" sign is gone. All signs are in `sites.js`, one entry per site.

An answer that broke off with an error rings like a finished one. If a site hides its stop button for more than 1.2 seconds in the middle of an answer, it rings there too; this was not seen on ChatGPT or Gemini, web search included.

Chromium freezes hidden tabs once about five others were used later, and a frozen chat neither finishes nor rings. The extension holds a Web Lock in the page while an answer is written, which keeps that tab awake.

## What was checked (2026-12-30)

| Site | End of an answer | Read aloud |
| --- | --- | --- |
| ChatGPT, Gemini | live pages, signed out, tab in front and hidden | imitated page |
| Claude, Grok, DeepSeek | imitated page; the signs were read in the sites' own scripts (all three ask for a login before answering) | imitated page |

Signed-in pages were not checked on any site. On the live pages `sites.js` and `content.js` ran as they are, with the browser's extension API replaced by a stub and no sound. The whole extension ran on the imitated pages:

```
node test/e2e.mjs
```

It needs `CHROMIUM_PATH`, a Chromium that still accepts `--load-extension`, runs headless and muted, and takes about a minute.
