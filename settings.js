const DEFAULTS = { action: 'sound', sound: 'bell', volume: 0.6, file: null };
const getSettings = () => chrome.storage.local.get(DEFAULTS);
