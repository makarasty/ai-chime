// Chrome runs this file alone, as a service worker; Firefox has a background page that has already loaded all three.
if (globalThis.importScripts) importScripts('settings.js');

// The stop button can vanish for a moment between two steps of one answer (a tool call, then text). The wait is here
// and not in the page because a hidden tab's timers can be a minute late.
const SETTLE_MS = 1200;
const TOGETHER_MS = 2000; // answers that end together ring once
const RING_FIRST_MS = 900; // the voice starts when the sound has mostly died away
const TALKING_MS = 10_000; // a site's voice takes a while to be heard
const PAGES = chrome.runtime.getManifest().content_scripts[0].matches;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Chrome's sound plays in an offscreen page: a service worker has no audio, and a background tab may be muted or frozen.
let creating;
let rangAt = -Infinity;
async function chime(settings) {
  if (performance.now() - rangAt < TOGETHER_MS) return;
  rangAt = performance.now();
  if (!chrome.offscreen) return playSound(settings);
  if (!(await chrome.offscreen.hasDocument())) {
    creating ??= chrome.offscreen
      .createDocument({ url: 'offscreen.html', reasons: ['AUDIO_PLAYBACK'], justification: 'Plays the sound when an answer is ready' })
      .finally(() => { creating = undefined; });
    await creating;
  }
  await chrome.runtime.sendMessage({ type: 'play', settings });
}

let spokeAt = -Infinity;
async function speak(tabId) {
  // Two chats must not talk at once.
  const before = spokeAt;
  if (performance.now() - before < TALKING_MS) return false;
  spokeAt = performance.now();
  const talking = await chrome.tabs.query({ url: PAGES, audible: true });
  if (!talking.length && await chrome.tabs.sendMessage(tabId, { type: 'speak' }).catch(() => false)) return true;
  spokeAt = before;
  return false;
}

async function answerEnded(tabId, watching) {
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

chrome.runtime.onMessage.addListener(async ({ type, at }, { tab }) => {
  if (type !== 'gone') return;
  await sleep(SETTLE_MS);
  const end = await chrome.tabs.sendMessage(tab.id, { type: 'ended?', at }).catch(() => false);
  if (end) answerEnded(tab.id, end.watching);
});

// Tabs open since before the extension was installed, updated or turned on have no working copy of the content script.
// Session storage is empty at exactly those moments, and at a browser start, when the pages are only loading.
async function adoptTabs() {
  if ((await chrome.storage.session.get('adopted')).adopted) return;
  await chrome.storage.session.set({ adopted: true });
  const { js } = chrome.runtime.getManifest().content_scripts[0];
  for (const tab of await chrome.tabs.query({ url: PAGES })) {
    chrome.scripting.executeScript({ target: { tabId: tab.id }, files: js }).catch(() => {}); // a sleeping tab gets it when it wakes
  }
}
adoptTabs();
