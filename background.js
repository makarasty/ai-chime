importScripts('settings.js');

// The sound plays in an offscreen page: a background tab may be muted, frozen or not allowed to start audio.
let creating;
async function chime() {
  if (!(await chrome.offscreen.hasDocument())) {
    creating ??= chrome.offscreen
      .createDocument({ url: 'offscreen.html', reasons: ['AUDIO_PLAYBACK'], justification: 'Plays the sound when an answer is ready' })
      .finally(() => { creating = undefined; });
    await creating;
  }
  await chrome.runtime.sendMessage({ type: 'play', settings: await getSettings() });
}

chrome.runtime.onMessage.addListener((message) => {
  if (message.type === 'chime') chime();
});
