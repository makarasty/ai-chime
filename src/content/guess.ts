// The reserve for the day a site changes its page and its own signs in sites.ts no longer fit. It works only after the
// user has sent a message and only until the site's sign is seen, and takes either of two things for "still writing":
// a button that looks like "stop" and was not there before, or text that keeps growing outside the text box.
import { ANY, type Site } from '../shared/sites.ts';

const SENT_MS = 3000; // the text box is emptied that soon after Enter or a click
const IDLE_MS = 120_000; // an answer that has not begun by then will not
const STEP_MS = 50;
const STEPS = 4;
const STEADY_MS = 800; // growing for less is a message put on the page, not an answer being written
const ENOUGH = 40; // characters beyond the user's own message, which is also put on the page
const QUIET_MS = 4000; // longer than the pauses inside an answer

const TEXT_BOX = 'textarea, [contenteditable="true"]';
const ELSEWHERE = `${TEXT_BOX}, nav, aside, [role="navigation"]`;

const textIn = (box: Element): string =>
  (box instanceof HTMLTextAreaElement ? box.value : (box.textContent ?? '')).replaceAll(/[\s\u200B\uFEFF]/gu, '');

export interface Surroundings {
  site: Site;
  visible: (selector: string) => HTMLElement[];
  chatId: () => string | undefined;
}

interface Sending {
  at: number;
  box: Element;
  length: number;
  /** "Stop" buttons that were there already: they stop something else. */
  before: Set<Element>;
}

interface Sent extends Sending {
  chat: string | undefined;
  grown: number;
  steps: number;
  firstStep: number;
  lastStep: number;
}

export class Guess {
  readonly #page: Surroundings;
  /** To be called when the text may have stopped growing: nothing on the page changes then. */
  readonly #again: () => void;
  #sending: Sending | undefined;
  #sent: Sent | undefined;
  #stop: HTMLElement | undefined;
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor(page: Surroundings, again: () => void) {
    this.#page = page;
    this.#again = again;
  }

  /** The user may be sending a message: Enter or a click while there is text in the box. */
  maybeSending(): void {
    const box = this.#page.visible(TEXT_BOX).find((el) => textIn(el) !== '');
    if (!box) return;
    const before = new Set(this.#page.visible(ANY.stop));
    this.#sending = { at: performance.now(), box, length: textIn(box).length, before };
  }

  /** Nothing to guess any more: the site's own sign is here, the answer has ended, or it was left. */
  rest(): void {
    this.#sent = undefined;
    this.#stop = undefined;
    clearTimeout(this.#timer);
  }

  /** Every change of the page comes here first. */
  notice(changes: MutationRecord[]): void {
    const now = performance.now();
    const sending = this.#sending;
    if (sending && (!sending.box.isConnected || textIn(sending.box) === '')) {
      this.#sending = undefined;
      this.rest();
      if (now - sending.at < SENT_MS) {
        this.#sent = {
          ...sending,
          at: now,
          chat: this.#page.chatId(),
          grown: 0,
          steps: 0,
          firstStep: now,
          lastStep: now,
        };
      }
    }
    if (this.#sent) this.#measure(this.#sent, changes, now);
  }

  #measure(sent: Sent, changes: MutationRecord[], now: number): void {
    let added = 0;
    for (const { type, target, addedNodes } of changes) {
      if (type === 'attributes') continue;
      const element = target instanceof Element ? target : target.parentElement;
      if (!element || element.closest(ELSEWHERE)) continue;
      if (type === 'characterData') added += 1;
      for (const node of addedNodes) added += node.textContent?.trim().length ?? 0;
    }
    if (added === 0) return;
    sent.grown += added;
    if (now - sent.lastStep > QUIET_MS) {
      sent.steps = 0;
      sent.firstStep = now;
    }
    if (sent.steps === 0 || now - sent.lastStep > STEP_MS) sent.steps += 1;
    sent.lastStep = now;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(this.#again, QUIET_MS + STEP_MS);
  }

  writing(): boolean {
    const sent = this.#sent;
    if (!sent) return false;
    const now = performance.now();
    const chat = this.#page.chatId();
    sent.chat ??= chat;
    if (sent.chat !== chat || now - Math.max(sent.at, sent.lastStep) > IDLE_MS) {
      this.rest();
      return false;
    }
    if (this.#stop?.isConnected !== true || !this.#stop.checkVisibility() || !this.#stop.matches(ANY.stop)) {
      this.#stop = this.#page.visible(ANY.stop).find((el) => !sent.before.has(el));
    }
    if (this.#stop) return true;
    const steady = sent.steps >= STEPS && sent.lastStep - sent.firstStep >= STEADY_MS;
    return steady && sent.grown > sent.length + ENOUGH && now - sent.lastStep < QUIET_MS;
  }
}
