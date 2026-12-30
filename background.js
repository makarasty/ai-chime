// Chrome runs this file alone, as a service worker; Firefox has a background page that has already loaded all three.
if (globalThis.importScripts) importScripts('settings.js');

const SETTLE_MS = 1200; // see content.js; the wait is here because a hidden tab's timers can be a minute late
const TOGETHER_MS = 2000; // answers that end together ring once
const TALKING_MS = 10_000; // a site's voice takes a while to be heard
const PAGES = chrome.runtime.getManifest().content_scripts[0].matches;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// One entry per chat tab: { state: 'writing' | 'done' | 'seen', at }. "done" is a finished answer not looked at yet.
const key = (tabId) => `tab:${tabId}`;
async function setTab(tabId, value) {
  await (value ? chrome.storage.session.set({ [key(tabId)]: value }) : chrome.storage.session.remove(key(tabId)));
  const done = Object.values(await chrome.storage.session.get()).filter(({ state }) => state === 'done').length;
  await chrome.action.setBadgeText({ text: done ? String(done) : '' });
}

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

async function answerGone(tabId) {
  await sleep(SETTLE_MS);
  const end = await chrome.tabs.sendMessage(tabId, { type: 'ended?' }).catch(() => null);
  if (end) await (end.silent ? setTab(tabId) : answerEnded(tabId, end.watching));
}

let spokeAt = -Infinity;
async function answerEnded(tabId, watching) {
  await setTab(tabId, { state: watching ? 'seen' : 'done', at: Date.now() });
  const settings = await getSettings();
  if (!settings.enabled) return;
  if (settings.action === 'speak') {
    // Two chats must not talk at once: the second one rings.
    const before = spokeAt;
    if (performance.now() - before > TALKING_MS) {
      spokeAt = performance.now();
      const talking = await chrome.tabs.query({ url: PAGES, audible: true });
      if (!talking.length && await chrome.tabs.sendMessage(tabId, { type: 'speak' }).catch(() => false)) return;
      spokeAt = before;
    }
  } else if (watching && settings.quiet) return;
  await chime(settings);
}

chrome.runtime.onMessage.addListener(({ type }, { tab }) => {
  if (!tab) return;
  if (type === 'writing') setTab(tab.id, { state: 'writing', at: Date.now() });
  if (type === 'gone') answerGone(tab.id);
  if (type === 'left') setTab(tab.id);
  if (type === 'seen') {
    chrome.storage.session.get(key(tab.id)).then(({ [key(tab.id)]: now }) => {
      if (now?.state === 'done') return setTab(tab.id, { ...now, state: 'seen' });
    });
  }
});

chrome.tabs.onRemoved.addListener((tabId) => setTab(tabId));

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
