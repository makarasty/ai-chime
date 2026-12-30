import { ANY, type Site } from '../shared/sites.ts';
import { Guess } from './guess.ts';

const visible = (selector: string): HTMLElement[] =>
  [...document.querySelectorAll<HTMLElement>(selector)].filter((el) => el.checkVisibility());

/** What the extension sees on a chat's page. */
export class Page {
  readonly site: Site;
  readonly guess: Guess;
  readonly visible = visible;
  readonly read: string;
  /** The site's own sign has been seen, so the page is as sites.ts knows it. */
  known = false;
  #sign: HTMLElement | undefined;

  /** `again` is called when the page has to be looked at though nothing on it has changed. */
  constructor(site: Site, again: () => void) {
    this.site = site;
    this.read = `${site.read}, ${ANY.read}`;
    this.guess = new Guess({ site, visible, chatId: () => this.chatId() }, again);
  }

  writing(): boolean {
    // Asked at every change of the page, hundreds of times an answer. The sign seen last is mostly still there, and
    // looking at it alone is hundreds of times cheaper (0.6 us against 0.4 ms) than searching a long chat for it again.
    const stays =
      this.#sign?.isConnected === true && this.#sign.matches(this.site.stop) && this.#sign.checkVisibility();
    if (!stays) [this.#sign] = visible(this.site.stop);
    if (this.#sign) {
      this.known = true;
      this.guess.rest();
      return true;
    }
    return this.guess.writing();
  }

  answers(): Element[] {
    const known = [...document.querySelectorAll(this.site.answer)];
    return known.length > 0 ? known : [...document.querySelectorAll(ANY.answer)];
  }

  /** A new conversation has no name until its first answer starts. */
  chatId(): string | undefined {
    const address = location.pathname + location.search;
    return this.site.chat.exec(address)?.slice(1).find(Boolean);
  }
}
