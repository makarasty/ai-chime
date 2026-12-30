const DEFAULTS = { ring: true, speak: false, always: true, sound: 'kalimba', volume: 0.6, file: null };
const getSettings = () => chrome.storage.local.get(DEFAULTS);
