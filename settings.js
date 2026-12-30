const DEFAULTS = { enabled: true, action: 'sound', sound: 'bell', volume: 0.6, quiet: true, file: null };
const getSettings = () => chrome.storage.local.get(DEFAULTS);
