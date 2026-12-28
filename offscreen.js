chrome.runtime.onMessage.addListener((message) => {
  if (message.type === 'play') playSound(message.settings);
});
