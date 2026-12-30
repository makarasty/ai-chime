// Watches the page and tells the background script what it sees; what to do about it is decided there.
(() => {
  // An installed or updated extension is also put into tabs that are already open: never twice into one page.
  if (globalThis.aiChime) return;
  globalThis.aiChime = true;

  const site = SITES.find(({ host }) => location.hostname === host);
  // The stop button can vanish for a moment between two steps of one answer (a tool call, then text).
  const SETTLE_MS = 1200;
  // Escape stops an answer on some sites and closes menus on all: only one right before the end counts.
  const ESCAPE_MS = 1500;
  // After a move to another conversation the old stop button can stay for a moment.
  const LEFTOVER_MS = 3000;
  const MENU_MS = 1500;
  const AFTERWARDS_MS = 5000; // time to be told to read the answer aloud

  const visible = (selector) => [...document.querySelectorAll(selector)].filter((el) => el.checkVisibility());
  const writing = () => visible(site.stop).length > 0;
  const answers = () => [...document.querySelectorAll(site.answer)];
  // A new conversation has no name until its first answer starts.
  const chatId = () => (location.pathname + location.search).match(site.chat)?.slice(1).find(Boolean);

  let run; // the answer being written
  let ended; // the last answer that ended
  let escapeAt = -Infinity;

  function tell(type) {
    chrome.runtime.sendMessage({ type }).catch(() => {});
  }

  // Chromium freezes the hidden tabs looked at longest ago, five or so stay awake, and a frozen page neither writes nor
  // answers. It leaves a page alone while that page holds a lock, so one is held for as long as an answer is written.
  function stayAwake() {
    const { promise, resolve } = Promise.withResolvers();
    navigator.locks.request(`ai-chime ${crypto.randomUUID()}`, () => promise);
    return resolve;
  }

  function start(afterSwitch) {
    run = {
      chat: chatId(),
      // What was on the page before: when the answer fails, an older one must not be read out as the new one.
      older: new Map(answers().map((el) => [el, el.textContent])),
      startedAt: performance.now(),
      afterSwitch,
      letSleep: stayAwake(),
    };
    tell('writing');
  }

  function drop() {
    run?.letSleep();
    run = undefined;
  }

  function check() {
    if (!chrome.runtime?.id) { // the extension was updated or turned off: a new copy watches this page
      drop();
      return observer.disconnect();
    }
    if (run?.chat && chatId() !== run.chat) {
      drop();
      tell('left');
      if (writing()) start(true);
    } else if (writing()) {
      if (run?.goneAt && run.byUser) drop(); // it was ended by the user, or seemed to be; what is written now is another
      if (!run) start(false);
      run.chat ??= chatId();
      run.goneAt = undefined;
    } else if (run && !run.goneAt) {
      run.goneAt = performance.now();
      run.byUser ||= run.goneAt - escapeAt < ESCAPE_MS;
      run.byUser ||= run.afterSwitch && run.goneAt - run.startedAt < LEFTOVER_MS;
      tell('gone');
    }
  }

  function endedNow() {
    check();
    // The background script's delay is a little shorter or longer than asked, hence the margin.
    if (!run?.goneAt || performance.now() - run.goneAt < SETTLE_MS - 100) return null;
    ended = run;
    run = undefined;
    setTimeout(ended.letSleep, AFTERWARDS_MS);
    return { silent: Boolean(ended.byUser), watching: watching() };
  }

  const watching = () => document.visibilityState === 'visible' && document.hasFocus();

  const inLastAnswer = (selector) => {
    const answer = answers().at(-1);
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

  // Not a polling loop: in a tab hidden for minutes the browser runs repeated timers once a minute.
  const appears = (find) => new Promise((resolve) => {
    const look = () => { const el = find(); if (el) done(el); };
    const done = (el) => { waiting.disconnect(); clearTimeout(timer); resolve(el); };
    const waiting = new MutationObserver(look);
    waiting.observe(document, { subtree: true, childList: true, attributes: true });
    const timer = setTimeout(done, MENU_MS);
    look();
  });

  // A long thread may take old answers off the page and put them back as new elements, so the text counts too, unless
  // there are more answers than before.
  const isOld = (answer) => ended.older.get(answer) === answer.textContent
    || (answers().length <= ended.older.size && [...ended.older.values()].includes(answer.textContent));

  async function speak() {
    const answer = answers().at(-1);
    const stale = () => run || chatId() !== ended.chat || !answer?.isConnected;
    if (!ended || stale() || isOld(answer)) return false;
    const read = inLastAnswer(site.read);
    if (read && !read.closest('[role="menu"]')) {
      press(read);
      return true;
    }
    const more = site.more && inLastAnswer(site.more);
    if (!more) return false;
    const typingIn = document.activeElement;
    const old = new Set(visible(site.read)); // a menu the user has open for another answer
    press(more);
    const item = await appears(() => { const el = inLastAnswer(site.read); return el && !old.has(el) && el; });
    const pressed = Boolean(item) && !stale();
    if (pressed) press(item);
    else if (more.ariaExpanded === 'true') more.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
    // A closing menu moves the focus to its button. Give it back, unless the user has moved on by then.
    await appears(() => more.ariaExpanded !== 'true');
    setTimeout(() => {
      const now = document.activeElement;
      if (now === document.body || now === more || now?.closest('[role="menu"]')) typingIn?.focus({ preventScroll: true });
    }, 100);
    return pressed;
  }

  chrome.runtime.onMessage.addListener(({ type }, _sender, reply) => {
    if (type === 'ended?') reply(endedNow());
    if (type === 'speak') {
      speak().then(reply, () => reply(false));
      return true;
    }
  });

  document.addEventListener('click', (event) => {
    const { isTrusted, target } = event;
    if (!isTrusted || !run) return;
    const stop = target.closest?.(site.stop);
    if (stop && !stop.matches(site.answer)) run.byUser = true;
    // Until the conversation has its name in the address, a click on the site's own link is the sign of leaving it.
    const link = target.closest?.('a[href]:not([target="_blank"], [href^="#"])');
    const newTab = event.ctrlKey || event.metaKey || event.shiftKey;
    if (!run.chat && link?.origin === location.origin && !newTab) run.byUser = true;
  }, true);
  window.addEventListener('popstate', () => { if (run && !run.chat) run.byUser = true; });
  document.addEventListener('keydown', ({ isTrusted, key }) => {
    if (isTrusted && key === 'Escape') escapeAt = performance.now();
  }, true);

  for (const type of ['focus', 'visibilitychange']) {
    window.addEventListener(type, () => { if (chrome.runtime?.id && watching()) tell('seen'); });
  }

  const observer = new MutationObserver(check);
  observer.observe(document, { subtree: true, childList: true, attributes: true });
  tell('left');
  check();
})();
