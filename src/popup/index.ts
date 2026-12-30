import type en from '../../public/_locales/en/messages.json';
import { getSettings, type Settings } from '../shared/settings.ts';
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

interface Tile {
  label: HTMLLabelElement;
  radio: HTMLInputElement;
  canvas: HTMLCanvasElement;
  wave: number[];
}
const tiles = new Map<Settings['sound'], Tile>();

function addTile(sound: Settings['sound'], name: string): void {
  const label = document.createElement('label');
  const radio = document.createElement('input');
  const title = document.createElement('span');
  const canvas = document.createElement('canvas');
  Object.assign(radio, { type: 'radio', name: 'sound', value: sound });
  title.textContent = name;
  label.append(radio, title, canvas);
  list.append(label);
  tiles.set(sound, { label, radio, canvas, wave: [] });
}

/** While a sound plays, its bars light up from the left; otherwise those of the chosen one are lit. */
function draw(sound: Settings['sound'], played = settings.sound === sound ? 1 : 0): void {
  const tile = tiles.get(sound);
  if (tile && tile.wave.length > 0) paint(tile.canvas, tile.wave, played);
}
const drawAll = (): void => {
  for (const sound of tiles.keys()) draw(sound);
};

async function measureTile(sound: Settings['sound']): Promise<void> {
  const tile = tiles.get(sound);
  if (!tile) return;
  if (sound !== 'file') tile.wave = await measure(sound, tile.canvas.offsetWidth);
  else if (settings.file) tile.wave = await measure({ file: settings.file.url }, tile.canvas.offsetWidth);
  draw(sound);
}

// The filled part of the track.
const fillVolume = (): void => {
  volume.style.setProperty('--volume', volume.value);
};

function showFile(): void {
  tiles.get('file')?.label.remove();
  tiles.delete('file');
  if (settings.file) addTile('file', settings.file.name);
  pickText.textContent = text(settings.file ? 'changeFile' : 'addFile');
  const chosen = tiles.get(settings.sound);
  if (chosen) chosen.radio.checked = true;
}

let frame = 0;
function listen(sound: Settings['sound']): void {
  void playSound({ ...settings, sound });
  cancelAnimationFrame(frame);
  drawAll();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const start = performance.now();
  const step = (): void => {
    const played = (performance.now() - start) / 1000 / WAVE_SECONDS;
    draw(sound, Math.min(1, Math.max(0, played)));
    if (played < 1) frame = requestAnimationFrame(step);
  };
  step();
}

// Only what was changed: a second settings page open elsewhere may be out of date.
async function save(changed: Partial<Settings>): Promise<void> {
  Object.assign(settings, changed);
  await chrome.storage.local.set(changed);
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
  listen(settings.sound);
});

// A click also comes with the arrow keys, and on the sound already chosen, to hear it again.
list.addEventListener('click', ({ target }) => {
  if (!(target instanceof HTMLInputElement)) return;
  const { value } = target;
  if (value !== 'file' && !isSound(value)) return;
  void save({ sound: value });
  listen(value);
});

async function pickFile(file: File): Promise<void> {
  error.textContent = '';
  try {
    await save({ file: { name: file.name, url: await makeClip(file) }, sound: 'file' });
  } catch {
    error.textContent = text('badFile');
    return;
  } finally {
    fileInput.value = ''; // so that the same file can be chosen again
  }
  showFile();
  await measureTile('file');
  listen('file');
}
fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0];
  if (file) void pickFile(file);
});

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', drawAll);

for (const sound of SOUND_NAMES) addTile(sound, text(sound));
showFile();
volume.valueAsNumber = settings.volume;
fillVolume();
await Promise.all([...tiles.keys()].map((sound) => measureTile(sound)));
