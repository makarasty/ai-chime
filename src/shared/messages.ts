import type { Choice } from './settings.ts';

/** From a chat's page to the background script: the "still writing" sign has gone, at this moment of the page's clock. */
export interface Gone {
  type: 'gone';
  at: number;
}

/** From the background script to a chat's page. `ended?` is answered with an Ending, `speak` with true if a voice started. */
export type ToPage = { type: 'ended?'; at: number } | { type: 'speak' };

/** False unless the answer has ended by itself and nothing more is being written. */
export type Ending =
  | false
  | {
      /** The chat is open in front of the user. */
      watching: boolean;
      /** The site's own sign was never seen: it has changed its page, and only the reserve noticed the end. */
      guessed: boolean;
    };

/** From the background script to the offscreen page. */
export interface Play {
  type: 'play';
  choice: Choice;
  volume: number;
}
