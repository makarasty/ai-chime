import type en from '../../public/_locales/en/messages.json';
import { changedSites } from '../shared/changed.ts';
import { type Choice, choiceFor, getSettings, type Settings } from '../shared/settings.ts';
import { SITES } from '../shared/sites.ts';
import { isSound, playSound, SOUND_NAMES } from '../shared/sounds.ts';
import { makeClip } from './clip.ts';
import { measure, paint, WAVE_SECONDS } from './wave.ts';

const text = (key: keyof typeof en): string => chrome.i18n.getMessage(key);

function find<T extends Element>(selector: string, type: new () => T): T {
  const element = document.querySelector(selector);
  if (!(element instanceof type)) throw new TypeError(`no ${selector}`);
  return element;
}
const form = find('form', HTMLFormElement);
const list = find('#sounds', HTMLElement);
const siteList = find('#site', HTMLSelectElement);
const volume = find('[name="volume"]', HTMLInputElement);
const pickText = find('#pick-text', HTMLElement);
const fileInput = find('#file', HTMLInputElement);
const error = find('#error', HTMLElement);
const switches = {
  ring: find('[name="ring"]', HTMLInputElement),
  speak: find('[name="speak"]', HTMLInputElement),
  always: find('[name="always"]', HTMLInputElement),
};

document.documentElement.lang = chrome.i18n.getUILanguage().startsWith('ru') ? 'ru' : 'en';
for (const node of document.querySelectorAll<HTMLElement>('[data-text]')) {
  node.textContent = chrome.i18n.getMessage(node.dataset['text'] ?? '');
}

const settings = await getSettings();

// The sounds shown are those of the site chosen in the list; undefined is the common choice.
const site = (): (typeof SITES)[number] | undefined => SITES.find(({ host }) => host === siteList.value);
const chosen = (): Choice => choiceFor(settings, site()?.host);
function isOwn(): boolean {
  const one = site();
  return one !== undefined && settings.sites[one.host] !== undefined;
}

/** What a tile stands for: a sound, the user's file, or "the same as for all sites". */
type Value = Choice['sound'] | 'same';
interface Tile {
  label: HTMLLabelElement;
  radio: HTMLInputElement;
  canvas: HTMLCanvasElement;
  wave: number[];
}
const tiles = new Map<Value, Tile>();
const isValue = (value: string): value is Value => value === 'same' || value === 'file' || isSound(value);
const lit = (): Value => (site() && !isOwn() ? 'same' : chosen().sound);

function addTile(value: Value, name: string): Tile {
  const label = document.createElement('label');
  const radio = document.createElement('input');
  const title = document.createElement('span');
  const canvas = document.createElement('canvas');
  Object.assign(radio, { type: 'radio', name: 'sound', value });
  title.textContent = name;
  label.append(radio, title, canvas);
  const tile = { label, radio, canvas, wave: [] };
  tiles.set(value, tile);
  return tile;
}

/** While a sound plays, its bars light up from the left; otherwise those of the chosen one are lit. */
function draw(value: Value, played = lit() === value ? 1 : 0): void {
  const tile = tiles.get(value);
  if (tile && tile.wave.length > 0) paint(tile.canvas, tile.wave, played);
}
const drawAll = (): void => {
  for (const value of tiles.keys()) draw(value);
};

/** The sound behind a tile. */
const choiceOf = (value: Value): Choice =>
  value === 'same' ? choiceFor(settings) : { sound: value, file: site() && !isOwn() ? null : chosen().file };

async function measureTile(value: Value): Promise<void> {
  const tile = tiles.get(value);
  if (!tile) return;
  const { sound, file } = choiceOf(value);
  if (sound !== 'file') tile.wave = await measure(sound, tile.canvas.offsetWidth);
  else if (file) tile.wave = await measure({ file: file.url }, tile.canvas.offsetWidth);
  draw(value);
}

// The filled part of the track.
const fillVolume = (): void => {
  volume.style.setProperty('--volume', volume.value);
};

/** The two tiles that differ from site to site: "the same" before all others, the own file after them. */
async function showSite(): Promise<void> {
  for (const value of ['same', 'file'] as const) {
    tiles.get(value)?.label.remove();
    tiles.delete(value);
  }
  const { file } = chosen();
  const own = !site() || isOwn();
  if (site()) list.prepend(addTile('same', text('sameAsAll')).label);
  if (file && own) list.append(addTile('file', file.name).label);
  pickText.textContent = text(file && own ? 'changeFile' : 'addFile');
  const tile = tiles.get(lit());
  if (tile) tile.radio.checked = true;
  drawAll();
  await Promise.all([measureTile('same'), measureTile('file')]);
}

/** The list says which sites have a sound of their own. */
function fillSites(): void {
  const { value } = siteList;
  const name = ({ sound, file }: Choice): string => (sound === 'file' ? (file?.name ?? '') : text(sound));
  const options = SITES.map((one) => {
    const own = settings.sites[one.host];
    return new Option(own ? `${one.name}: ${name(own)}` : one.name, one.host);
  });
  siteList.replaceChildren(new Option(text('allSites'), ''), ...options);
  siteList.value = value;
}

let frame = 0;
function listen(value: Value): void {
  void playSound(choiceOf(value), settings.volume);
  cancelAnimationFrame(frame);
  drawAll();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const start = performance.now();
  const step = (): void => {
    const played = (performance.now() - start) / 1000 / WAVE_SECONDS;
    draw(value, Math.min(1, Math.max(0, played)));
    if (played < 1) frame = requestAnimationFrame(step);
  };
  step();
}

// Only what was changed: a second settings page open elsewhere may be out of date.
async function save(changed: Partial<Settings>): Promise<void> {
  Object.assign(settings, changed);
  await chrome.storage.local.set(changed);
}

/** For the site in the list or, with none chosen there, for all. Undefined: that site has no sound of its own. */
async function choose(choice: Choice | undefined): Promise<void> {
  const one = site();
  if (one) {
    const { [one.host]: _old, ...others } = settings.sites;
    await save({ sites: choice ? { ...others, [one.host]: choice } : others });
    fillSites();
  } else if (choice) await save(choice);
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
});
for (const name of ['ring', 'speak', 'always'] as const) {
  switches[name].checked = settings[name];
  switches[name].addEventListener('change', () => {
    void save({ [name]: switches[name].checked });
  });
}
volume.addEventListener('input', fillVolume);
volume.addEventListener('change', () => {
  void save({ volume: volume.valueAsNumber });
  listen(lit());
});

// A click also comes with the arrow keys, and on the sound already chosen, to hear it again.
list.addEventListener('click', ({ target }) => {
  if (!(target instanceof HTMLInputElement)) return;
  const { value } = target;
  if (!isValue(value)) return;
  void choose(value === 'same' ? undefined : choiceOf(value));
  listen(value);
});

async function pickFile(file: File): Promise<void> {
  error.textContent = '';
  try {
    await choose({ sound: 'file', file: { name: file.name, url: await makeClip(file) } });
  } catch {
    error.textContent = text('badFile');
    return;
  } finally {
    fileInput.value = ''; // so that the same file can be chosen again
  }
  await showSite();
  listen('file');
}
fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0];
  if (file) void pickFile(file);
});

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', drawAll);

async function showChanged(): Promise<void> {
  const hosts = await changedSites();
  const names = SITES.filter(({ host }) => hosts.includes(host))
    .map(({ name }) => name)
    .join(', ');
  if (names === '') return;
  const { version } = chrome.runtime.getManifest();
  const issue = new URLSearchParams({
    title: `${names}: the page has changed`,
    body: `AI Chime ${version} no longer sees the site's own "stop" button on ${names}.`,
  });
  find('#changed span', HTMLElement).textContent = chrome.i18n.getMessage('changed', names);
  const link = find('#changed a', HTMLAnchorElement);
  link.textContent = text('report');
  link.href = `https://github.com/makarasty/ai-chime/issues/new?${issue}`;
  find('#changed', HTMLElement).hidden = false;
}

siteList.addEventListener('change', () => {
  void showSite();
});

for (const sound of SOUND_NAMES) list.append(addTile(sound, text(sound)).label);
fillSites();
volume.valueAsNumber = settings.volume;
fillVolume();
await Promise.all([...SOUND_NAMES.map((sound) => measureTile(sound)), showSite(), showChanged()]);
