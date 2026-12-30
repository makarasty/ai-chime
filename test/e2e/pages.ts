// Imitated pages of all the sites. They carry the signs from sites.ts, so the tests on them prove the extension's
// logic, not that a site still has its signs.

export interface FakePage {
  /** The button while an answer is being written, and after. */
  stop: string;
  idle: string;
  answer: (inner: string) => string;
  /** The read-aloud button, in its menu where the site has one. */
  read: string;
}

const menu = (item: string): string =>
  `<button aria-haspopup="menu" onpointerdown="if(!window.m){m=document.body.appendChild(document.createElement('div'));m.innerHTML=this.dataset.item}" data-item="${item.replaceAll('"', '&quot;')}">more</button>`;
// The title tells which answer was read, and how many times.
const read = (attrs: string, inner = 'read'): string =>
  `<button ${attrs} onclick="document.title+='read'+(this.closest('.old')?'-old':'')">${inner}</button>`;

export const PAGES: Record<string, FakePage> = {
  'https://chatgpt.com/c/11111111-aaaa': {
    stop: '<button data-composer-submit data-stop-generating>s</button>',
    idle: '<button data-composer-submit>s</button>',
    answer: (inner) => `<section data-turn="assistant">${inner}</section>`,
    read: menu(read('role="menuitem" data-testid="voice-play-turn-action-button"')),
  },
  // The page of a signed-in visitor.
  'https://chatgpt.com/c/11111111-bbbb': {
    stop: '<button data-composer-primary-action><svg><path d="M4.5 5.75C4.5 5.05964 5.05964 4.5"></path></svg>s</button>',
    idle: '<button data-composer-primary-action data-composer-voice-start="true">s</button>',
    answer: (inner) => `<div data-turn-key="1">${inner}</div>`,
    read: `<div class="turn-action-controls">${read('aria-label="Read aloud"', '<svg><path d="M9.75122 4.09203C9.75122 3.61482"></path></svg>read')}</div>`,
  },
  'https://claude.ai/chat/11111111-aaaa': {
    stop: '<button data-testid="chat-input-stop">s</button>',
    idle: '',
    answer: (inner) =>
      `<div data-testid="assistant-message" data-is-streaming="false">${inner.split(' ')[0] ?? ''}</div>${inner}`,
    read: read('data-testid="action-bar-read-aloud"'),
  },
  'https://gemini.google.com/app/1111111111aaaaaa': {
    stop: '<gem-icon-button class="send-button stop">s</gem-icon-button>',
    idle: '<gem-icon-button class="send-button">s</gem-icon-button>',
    answer: (inner) => `<model-response>${inner}</model-response>`,
    read: `<gem-icon-button data-test-id="more-menu-button">${menu(read('role="menuitem" data-test-id="tts-button"'))}</gem-icon-button>`,
  },
  // The newer of the two pages Gemini serves.
  'https://gemini.google.com/app/1111111111bbbbbb': {
    stop: '<button data-test-id="stop-button">s</button>',
    idle: '',
    answer: (inner) => `<section data-test-id="model-response">${inner}</section>`,
    read: menu(read('role="menuitem" data-test-id="tts-button"')),
  },
  'https://grok.com/c/11111111-aaaa': {
    stop: '<button data-testid="composer-stop">s</button>',
    idle: '<button data-testid="chat-submit">s</button>',
    answer: (inner) =>
      `<div data-testid="assistant-message">${inner.split(' ')[0] ?? ''}</div><div data-testid="response-footer-actions">${inner}</div>`,
    read: menu(read('role="menuitem"', '<svg><use href="#icon-sm-speaker-waves"></use></svg>')),
  },
  'https://chat.deepseek.com/a/chat/s/11111111-aaaa': {
    stop: '<div class="ds-button" role="button"><svg><path d="M2 4.88C2 3.68009 2 3.08013"></path></svg>s</div>',
    idle: '<div class="ds-button" role="button">s</div>',
    answer: (inner) => `<div class="ds-message">${inner}</div>`,
    read: read('aria-label="Read aloud"'),
  },
};

export const serve = (url: string): string | undefined => {
  const page = PAGES[url];
  return page
    ? `<!doctype html><textarea></textarea><main></main><button aria-haspopup="menu" onpointerdown="document.title+='wrong'">+</button><div id="composer">${page.idle}</div>`
    : undefined;
};
