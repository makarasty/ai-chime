import type { Ending, Gone, Play, ToPage } from '../shared/messages.ts';
import { getSettings, type Settings } from '../shared/settings.ts';
import { PAGES } from '../shared/sites.ts';
import { playSound } from '../shared/sounds.ts';

// The stop button can vanish for a moment between two steps of one answer (a tool call, then text). The wait is here
// and not in the page because a hidden tab's timers can be a minute late.
const SETTLE_MS = 1200;
const TOGETHER_MS = 2000; // answers that end together ring once
const RING_FIRST_MS = 900; // the voice starts when the sound has mostly died away
const TALKING_MS = 10_000; // a site's voice takes a while to be heard

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

// A tab that was closed, is asleep or has no copy of the content script gives no answer.
const ask = <Reply>(tabId: number, question: ToPage): Promise<Reply | false> =>
  chrome.tabs.sendMessage<ToPage, Reply>(tabId, question).catch(() => false);

let creating: Promise<void> | undefined;
let rangAt = -Infinity;
async function chime(settings: Settings): Promise<void> {
  if (performance.now() - rangAt < TOGETHER_MS) return;
  rangAt = performance.now();
  // Chromium's sound plays in an offscreen page: a service worker has no audio, and a background tab may be muted or
  // frozen. Firefox has no such pages and needs none: its background script is a page itself.
  if (!('offscreen' in chrome)) {
    await playSound(settings);
    return;
  }
  if (!(await chrome.offscreen.hasDocument())) {
    creating ??= chrome.offscreen
      .createDocument({
        url: 'offscreen/index.html',
        reasons: ['AUDIO_PLAYBACK'],
        justification: 'Plays the sound when an answer is ready',
      })
      .finally(() => {
        creating = undefined;
      });
    await creating;
  }
  await chrome.runtime.sendMessage<Play>({ type: 'play', settings });
}

let spokeAt = -Infinity;
/** True if the site has started to read the answer aloud. */
async function speak(tabId: number): Promise<boolean> {
  // Two chats must not talk at once.
  const before = spokeAt;
  if (performance.now() - before < TALKING_MS) return false;
  spokeAt = performance.now();
  const talking = await chrome.tabs.query({ url: PAGES, audible: true });
  if (talking.length === 0 && (await ask<boolean>(tabId, { type: 'speak' }))) return true;
  spokeAt = before;
  return false;
}

async function answerEnded(tabId: number, watching: boolean): Promise<void> {
  const settings = await getSettings();
  if (watching && !settings.always) return;
  if (settings.ring) {
    await chime(settings);
    if (!settings.speak) return;
    await sleep(RING_FIRST_MS);
    await speak(tabId);
  } else if (settings.speak && !(await speak(tabId))) {
    await chime(settings); // nothing to read it with: silence would look like an answer still being written
  }
}

async function signGone(tabId: number, at: number): Promise<void> {
  await sleep(SETTLE_MS);
  const ending = await ask<Ending>(tabId, { type: 'ended?', at });
  if (ending !== false) await answerEnded(tabId, ending.watching);
}

chrome.runtime.onMessage.addListener((message: Gone | Play, { tab }) => {
  if (message.type === 'gone' && tab?.id !== undefined) void signGone(tab.id, message.at);
});

// Tabs open since before the extension was installed, updated or turned on have no working copy of the content script.
// Session storage is empty at exactly those moments, and at a browser start, when the pages are only loading.
async function adoptTabs(): Promise<void> {
  const { adopted } = await chrome.storage.session.get<{ adopted?: true }>('adopted');
  if (adopted) return;
  await chrome.storage.session.set({ adopted: true });
  for (const { id } of await chrome.tabs.query({ url: PAGES })) {
    if (id === undefined) continue;
    // A sleeping tab refuses, and gets the script when it wakes.
    chrome.scripting.executeScript({ target: { tabId: id }, files: ['content.js'] }).catch(() => {});
  }
}
// A service worker may not wait at its top level.
void adoptTabs(); // oxlint-disable-line unicorn/prefer-top-level-await
