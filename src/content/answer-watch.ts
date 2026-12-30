import type { Ending } from '../shared/messages.ts';
import { ANY } from '../shared/sites.ts';
import type { Page } from './page.ts';

// Escape stops an answer on some sites and closes menus on all: only one right before the end counts.
const ESCAPE_MS = 1500;
// After a move to another conversation the old stop button can stay for a moment.
const LEFTOVER_MS = 3000;
const AFTERWARDS_MS = 5000; // time to be told to read the answer aloud

/** One answer, from the first sign of it being written. */
export interface Answer {
  chat: string | undefined;
  /** What was on the page before: when the answer fails, an older one must not be read out as the new one. */
  older: Map<Element, string | null>;
  startedAt: number;
  afterSwitch: boolean;
  /** When the "still writing" sign went; it may come back. */
  goneAt: number | undefined;
  /** The user stopped it, or left it. */
  byUser: boolean;
  letSleep: () => void;
}

// Chromium freezes the hidden tabs looked at longest ago, five or so stay awake, and a frozen page neither writes nor
// answers. It leaves a page alone while that page holds a lock, so one is held for as long as an answer is written.
function stayAwake(): () => void {
  const { promise, resolve } = Promise.withResolvers<void>();
  void navigator.locks.request(`ai-chime ${crypto.randomUUID()}`, () => promise);
  return resolve;
}

export class AnswerWatch {
  /** The answer being written. */
  current: Answer | undefined;
  /** The last answer that ended. */
  ended: Answer | undefined;
  #escapeAt = -Infinity;
  readonly #page: Page;
  readonly #tellGone: (at: number) => void;

  constructor(page: Page, tellGone: (at: number) => void) {
    this.#page = page;
    this.#tellGone = tellGone;
  }

  #start(afterSwitch: boolean): Answer {
    this.current = {
      chat: this.#page.chatId(),
      older: new Map(this.#page.answers().map((el) => [el, el.textContent])),
      startedAt: performance.now(),
      afterSwitch,
      goneAt: undefined,
      byUser: false,
      letSleep: stayAwake(),
    };
    return this.current;
  }

  drop(): void {
    this.current?.letSleep();
    this.current = undefined;
  }

  /** Called at every change of the page. */
  check(): void {
    const page = this.#page;
    if (this.current?.chat !== undefined && page.chatId() !== this.current.chat) {
      this.drop();
      if (page.writing()) this.#start(true);
    } else if (page.writing()) {
      // It was ended by the user, or seemed to be; what is written now is another.
      if (this.current?.goneAt !== undefined && this.current.byUser) this.drop();
      const answer = this.current ?? this.#start(false);
      answer.chat ??= page.chatId();
      answer.goneAt = undefined;
    } else if (this.current && this.current.goneAt === undefined) {
      const answer = this.current;
      const now = performance.now();
      answer.goneAt = now;
      if (now - this.#escapeAt < ESCAPE_MS) answer.byUser = true;
      if (answer.afterSwitch && now - answer.startedAt < LEFTOVER_MS) answer.byUser = true;
      this.#tellGone(now);
    }
  }

  /** Has the answer whose sign went at that moment really ended? */
  endingAt(at: number): Ending {
    this.check();
    const answer = this.current;
    if (answer?.goneAt !== at) return false; // it came back since then
    this.ended = answer;
    this.current = undefined;
    this.#page.guess.rest();
    setTimeout(answer.letSleep, AFTERWARDS_MS);
    if (answer.byUser) return false;
    const watching = document.visibilityState === 'visible' && document.hasFocus();
    return { watching, guessed: !this.#page.known };
  }

  /** Notices the user stopping an answer or leaving it: that end is no news to them. */
  watchUser(): void {
    document.addEventListener(
      'click',
      (event) => {
        if (!event.isTrusted || !(event.target instanceof Element)) return;
        const answer = this.current;
        if (!answer) {
          this.#page.guess.maybeSending();
          return;
        }
        const { site } = this.#page;
        const stop = event.target.closest(`${site.stop}, ${ANY.stop}`);
        if (stop && !stop.matches(site.answer)) answer.byUser = true;
        // Until the conversation has its name in the address, a click on the site's own link is the sign of leaving it.
        const link = event.target.closest<HTMLAnchorElement>('a[href]:not([target="_blank"], [href^="#"])');
        const newTab = event.ctrlKey || event.metaKey || event.shiftKey;
        if (answer.chat === undefined && link?.origin === location.origin && !newTab) answer.byUser = true;
      },
      true,
    );
    window.addEventListener('popstate', () => {
      if (this.current && this.current.chat === undefined) this.current.byUser = true;
    });
    document.addEventListener(
      'keydown',
      ({ isTrusted, key, shiftKey, isComposing }) => {
        if (!isTrusted) return;
        if (key === 'Enter' && !shiftKey && !isComposing) this.#page.guess.maybeSending();
        if (key !== 'Escape') return;
        const closesMenu = this.#page.visible('[role="menu"], [role="listbox"], [role="dialog"]').length > 0;
        if (!closesMenu) this.#escapeAt = performance.now();
      },
      true,
    );
  }
}
