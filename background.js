// Chrome runs this file alone, as a service worker; Firefox has a background page that has already loaded all three.
if (globalThis.importScripts) importScripts('settings.js');

// Chrome's sound plays in an offscreen page: a service worker has no audio, and a background tab may be muted or frozen.
let creating;
async function chime() {
  const settings = await getSettings();
  if (!chrome.offscreen) return playSound(settings);
  if (!(await chrome.offscreen.hasDocument())) {
    creating ??= chrome.offscreen
      .createDocument({ url: 'offscreen.html', reasons: ['AUDIO_PLAYBACK'], justification: 'Plays the sound when an answer is ready' })
      .finally(() => { creating = undefined; });
    await creating;
  }
  await chrome.runtime.sendMessage({ type: 'play', settings });
}

chrome.runtime.onMessage.addListener((message) => {
  if (message.type === 'chime') chime();
});
