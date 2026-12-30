const site = SITES.find(({ host }) => location.hostname === host);

// The stop button can vanish for a moment between two steps of one answer (a tool call, then text).
const SETTLE_MS = 1200;
// An answer that ends this soon after a press on Stop or Escape was ended by the user, who needs no sound.
const USER_STOP_MS = 3000;

const visible = (selector) => [...document.querySelectorAll(selector)].filter((el) => el.checkVisibility());
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// The long part of the path names the conversation; a new one has none until its first answer starts.
// ChatGPT first shows a temporary "WEB:..." name, which it replaces while answering.
const chatId = () => location.pathname.split('/').findLast((part) => part.length >= 12 && !part.startsWith('WEB:'));

let answering = false;
let chat;
let userStopAt = -Infinity;
let timer;

function check() {
  if (visible(site.stop).length) {
    clearTimeout(timer);
    timer = undefined;
    if (!answering) {
      answering = true;
      chat = undefined;
    }
    chat ??= chatId();
  } else if (answering && !timer) {
    const stoppedByUser = performance.now() - userStopAt < USER_STOP_MS;
    timer = setTimeout(finish, SETTLE_MS, stoppedByUser);
  }
}

async function finish(stoppedByUser) {
  timer = undefined;
  answering = false;
  // Opening another conversation also removes the stop button: that answer has not ended.
  if (stoppedByUser || chatId() !== (chat ?? chatId())) return;
  const { action } = await getSettings();
  if (action === 'speak' && (await speak())) return;
  chrome.runtime.sendMessage({ type: 'chime' });
}

const inLastAnswer = (selector) => {
  const answer = [...document.querySelectorAll(site.answer)].at(-1);
  return answer && visible(selector).findLast((el) =>
    !el.disabled && answer.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
};

// Menus open on pointerdown, mousedown or click, depending on the library the site uses.
function press(el) {
  for (const type of ['pointerover', 'mouseover', 'pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
    const Event = type.startsWith('pointer') ? PointerEvent : MouseEvent;
    el.dispatchEvent(new Event(type, { bubbles: true, cancelable: true, composed: true, button: 0, pointerType: 'mouse' }));
  }
  el.click();
}

async function speak() {
  let read = inLastAnswer(site.read);
  const more = !read && site.more && inLastAnswer(site.more);
  if (more) {
    const typingIn = document.activeElement;
    press(more);
    for (let i = 0; i < 4 && !read; i++) {
      await sleep(250);
      read = inLastAnswer(site.read);
    }
    if (read) press(read);
    else document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
    await sleep(250); // a closing menu takes the focus for its own button
    typingIn.focus({ preventScroll: true });
  } else if (read) {
    press(read);
  }
  return Boolean(read);
}

document.addEventListener('click', (event) => {
  if (event.isTrusted && event.target.closest?.(site.stop)) userStopAt = performance.now();
}, true);
document.addEventListener('keydown', (event) => {
  if (event.isTrusted && event.key === 'Escape') userStopAt = performance.now();
}, true);

new MutationObserver(check).observe(document, { subtree: true, childList: true, attributes: true });
check();
