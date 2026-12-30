import type { AnswerWatch } from './answer-watch.ts';
import type { Page } from './page.ts';

const MENU_MS = 1500;

// Menus open on pointerdown, mousedown or click, depending on the library the site uses.
function press(el: HTMLElement): void {
  const init = { bubbles: true, cancelable: true, composed: true, button: 0 };
  for (const type of ['pointerover', 'mouseover', 'pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
    el.dispatchEvent(
      type.startsWith('pointer')
        ? new PointerEvent(type, { ...init, pointerType: 'mouse' })
        : new MouseEvent(type, init),
    );
  }
  el.click();
}

// Not a polling loop: in a tab hidden for minutes the browser runs repeated timers once a minute.
function appears<T>(look: () => T | undefined): Promise<T | undefined> {
  return new Promise((resolve) => {
    const done = (found?: T): void => {
      waiting.disconnect();
      clearTimeout(timer);
      resolve(found);
    };
    const check = (): void => {
      const found = look();
      if (found !== undefined) done(found);
    };
    const waiting = new MutationObserver(check);
    waiting.observe(document, { subtree: true, childList: true, attributes: true });
    const timer = setTimeout(() => {
      done();
    }, MENU_MS);
    check();
  });
}

/** Presses the site's read-aloud button of the answer that has just ended. False if there is nothing to press. */
export async function readAloud(page: Page, watch: AnswerWatch): Promise<boolean> {
  const { site, visible } = page;
  const { ended } = watch;
  const answer = page.answers().at(-1);
  if (!ended || !answer) return false;

  const stale = (): boolean => watch.current !== undefined || page.chatId() !== ended.chat || !answer.isConnected;
  // A long thread may take old answers off the page and put them back as new elements, so the text counts too, unless
  // there are more answers than before.
  const isOld =
    ended.older.get(answer) === answer.textContent ||
    (page.answers().length <= ended.older.size && [...ended.older.values()].includes(answer.textContent));
  if (stale() || isOld) return false;

  const inAnswer = (selector: string): HTMLElement | undefined =>
    visible(selector).findLast(
      (el) =>
        !(el instanceof HTMLButtonElement && el.disabled) &&
        ((page.answers().at(-1) ?? answer).compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
    );

  const read = inAnswer(page.read);
  if (read && !read.closest('[role="menu"]')) {
    press(read);
    return true;
  }
  const more = site.more === undefined ? undefined : inAnswer(site.more);
  if (!more) return false;

  const typingIn = document.activeElement;
  const old = new Set(visible(page.read)); // a menu the user has open for another answer
  press(more);
  const item = await appears(() => {
    const el = inAnswer(page.read);
    return el && !old.has(el) ? el : undefined;
  });
  const pressed = item !== undefined && !stale();
  if (pressed) press(item);
  else if (more.ariaExpanded === 'true') {
    more.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
  }
  // A closing menu moves the focus to its button. Give it back, unless the user has moved on by then.
  await appears(() => (more.ariaExpanded === 'true' ? undefined : true));
  setTimeout(() => {
    const now = document.activeElement;
    const lost = now === document.body || now === more || Boolean(now?.closest('[role="menu"]'));
    if (lost && typingIn instanceof HTMLElement) typingIn.focus({ preventScroll: true });
  }, 100);
  return pressed;
}
