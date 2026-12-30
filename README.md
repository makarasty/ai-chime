<div align="center">

<img src="public/icons/128.png" width="96" alt="">

# AI Chime

**Rings when the AI has finished its answer, so you can go and do something else.**

ChatGPT, Claude, Gemini, Grok, DeepSeek

<img src="docs/hero.gif" width="838" alt="A bell sleeps while an AI chat writes its answer, then wakes up and rings when the answer is done">

</div>

A small browser extension. Ask, switch to another tab or walk away with your headphones on, and come back at the sound. It can also press the site's own read-aloud button, so the answer is read to you.

- **Rings from a background tab**, also when many tabs are open.
- **Eight sounds**, or a file of your own, and every site can have its own.
- **Sound, read aloud or both.** Each has its own switch.
- **Quiet when it should be:** no ring if you pressed Stop, one ring if several chats finish together.
- **Nothing leaves your browser.** No account, no server, no analytics, no other people's code inside.

## Install

Brave, Chrome, Edge or another Chromium browser, version 123 or newer:

1. [Download ai-chime.zip](https://github.com/makarasty/ai-chime/releases/latest/download/ai-chime.zip) and unpack it into a folder you will keep. The browser loads the extension from there at every start.
2. Open `chrome://extensions` (`brave://extensions`, `edge://extensions`) and turn on **Developer mode**. Leave it on.
3. Press **Load unpacked** and choose the folder with `manifest.json`.

Chats that are already open start ringing at once. To update, replace the files and press the reload button on the extension's card.

<details>
<summary>Firefox 142 or newer (not tested)</summary>

Open `about:debugging#/runtime/this-firefox`, press **Load Temporary Add-on** and choose `manifest.json`. Firefox removes it when it closes; a permanent install needs the extension signed by Mozilla. If choosing a sound file closes the popup, open the same page from the extension's options.

</details>

## Pick your sound

<img src="docs/popup.gif" width="340" align="right" alt="The settings: three switches, eight sounds drawn as waves that light up while they play, and the volume">

Click the bell in the toolbar. A click on a sound plays it and chooses it.

| Setting | What it does |
| --- | --- |
| **Play a sound** | Rings when the answer is done. |
| **Read the answer aloud** | Presses the site's own button. With the sound on, the voice follows it. If there is no such button, you hear the sound. |
| **Even when I have this chat open** | On: always. Off: only when you are looking at something else. |
| **All sites** ▾ | Choose a site there to give it a sound of its own: you will hear who has finished. |
| **Add your own sound** | Keeps the first 8 seconds of an mp3, wav, ogg or m4a, as loud as the built-in ones. |

The settings are in English and Russian and follow the browser's language.

<br clear="both">

## Does it work on my site?

| Site | Rings at the end of an answer | Reads aloud |
| --- | --- | --- |
| ChatGPT | ✅ signed in and out | ✅ signed in |
| Gemini | ✅ signed in and out | ✅ with its tab in front |
| DeepSeek | ✅ signed in | ✅ |
| Claude | 🧪 | 🧪 |
| Grok | ✅ signed in | 🧪 |

✅ the extension did it on the real site on 2026-12-30.
🧪 checked only on an imitated page.

Gemini draws the buttons under an answer only once you look at the tab, so in the background it rings instead of reading. If your site does not ring, please [open an issue](https://github.com/makarasty/ai-chime/issues).

**When a site changes its page**, the extension does not go silent at once. If it no longer finds the button it knows, it looks for any new button that is called "stop", and without one it waits until the text of the answer stops growing. The settings then say which site has changed and have a link to report it. [A daily check](https://github.com/makarasty/ai-chime/actions/workflows/sites.yml) asks Gemini a question and reads its scripts; the other four show it a check for robots or a sign-in, so there your report is the only news.

<details>
<summary>When it stays silent, and when it rings by mistake</summary>

It stays silent when

- the browser itself has no sound: click a sound in the settings, and if you hear nothing, look for the browser in the volume mixer of Windows.
- you are looking at the chat and the third switch is off;
- you pressed Stop, or Escape right before the end;
- you opened another conversation in the same tab before the answer ended;
- you opened the chat less than three seconds before its answer ended;
- another answer rang less than two seconds ago;
- the site changed its page so much that the reserve above does not help either: for example, it answers in a few words and shows no button called "stop".

An answer that broke off with an error rings like a finished one. If a site hides its stop button for more than 1.2 seconds in the middle of an answer, it rings there too; this was not seen on ChatGPT or Gemini, web search included.

</details>

## Is it safe?

It runs only on the five sites, and your chats are not saved or sent anywhere: there is no server to send them to. It looks for the button that stops an answer and the button that reads it aloud. To tell a new answer from an older one it compares their text inside the open page. Your settings and your sound file stay on your computer. More in [PRIVACY.md](PRIVACY.md).

| Permission | Why |
| --- | --- |
| The five sites | To see that an answer has ended. It runs nowhere else. |
| `storage` | Your settings. |
| `offscreen` | A hidden page that plays the sound: Chromium's background scripts cannot. |
| `scripting` | To start in chats that were open before the extension was installed. |

## How it works

While an answer is being written, every one of these sites shows a stop button. The script in the page watches it; when it is gone, the background script waits 1.2 seconds, because it can vanish between two steps of one answer, asks the page again and rings. Chromium freezes hidden tabs once about five others were used later, so the page holds a Web Lock until the answer is done. The sounds are made with Web Audio as they play, there are no audio files.

**A site stopped ringing?** Its signs are one entry in [`src/shared/sites.ts`](src/shared/sites.ts), and that is usually the only thing to change. The reserve is in [`src/content/guess.ts`](src/content/guess.ts).

## Build it yourself

TypeScript, built with Vite; nothing from npm ends up in the extension. Node 22.18 or newer:

```
npm install
npm run build   # makes dist/, the folder to load in the browser
npm run check   # types, lint, format
npm test        # the real extension in a real browser, on imitated pages of all five sites
```

The tests need `CHROMIUM_PATH`, a Chromium that still accepts `--load-extension`: Chrome for Testing or Chromium, not Google Chrome. They run headless and muted. `npm run pictures` draws the icons and the pictures of this page again and needs ffmpeg.

| Folder | What is in it |
| --- | --- |
| `src/content` | Watches the page: `answer-watch.ts` decides when an answer has ended, `guess.ts` helps on a page that has changed, `read-aloud.ts` presses the button. |
| `src/background` | Decides whether to ring, to read or to stay silent. |
| `src/offscreen` | The hidden page that plays the sound. |
| `src/popup` | The settings. |
| `src/shared` | The sites, the sounds, the settings, the messages between the parts. |

AI Chime is not made by or connected with OpenAI, Anthropic, Google, xAI or DeepSeek.

## License

[MIT](LICENSE). The pictures use the [Zen Maru Gothic](docs/art/zen-maru-gothic-LICENSE.txt) font (SIL OFL 1.1).
