const site = SITES.find(({ hosts }) => hosts.some((host) => location.hostname === host || location.hostname.endsWith('.' + host)));

// The stop button can vanish for a moment between two steps of one answer (a tool call, then text).
const SETTLE_MS = 1200;

const visible = (selector) => [...document.querySelectorAll(selector)].find((el) => el.checkVisibility());
// The long id in the address names the conversation; a new one has none until its first answer starts.
const chatId = () => location.href.match(/[0-9a-z-]{12,}(?=[/?#&]|$)/i)?.[0];

let answering = false;
let chat;
let stoppedByUser = false;
let timer;

function check() {
  if (visible(site.stop)) {
    clearTimeout(timer);
    timer = undefined;
    if (!answering) {
      answering = true;
      stoppedByUser = false;
      chat = undefined;
    }
    chat ??= chatId();
  } else if (answering && !timer) {
    timer = setTimeout(finish, SETTLE_MS);
  }
}

async function finish() {
  timer = undefined;
  answering = false;
  // Opening another conversation also removes the stop button: that answer has not ended.
  if (stoppedByUser || chatId() !== (chat ?? chatId())) return;
  const { action } = await getSettings();
  if (action === 'speak' && (await speak())) return;
  chrome.runtime.sendMessage({ type: 'chime' });
}

document.addEventListener('click', (event) => {
  if (event.isTrusted && event.target.closest?.(site.stop)) stoppedByUser = true;
}, true);

new MutationObserver(check).observe(document, { subtree: true, childList: true, attributes: true });
check();
