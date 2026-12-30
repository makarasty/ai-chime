const form = document.querySelector('form');
const list = document.getElementById('sounds');
const fileInput = document.getElementById('file');
const error = document.getElementById('error');
const WAVE_SECONDS = 2;
const WAVE_RATE = 8000;
const BAR = 3; // px from one bar to the next
const text = chrome.i18n.getMessage;

document.documentElement.lang = chrome.i18n.getUILanguage().startsWith('ru') ? 'ru' : 'en';
for (const node of document.querySelectorAll('[data-text]')) node.textContent = text(node.dataset.text);

let settings;

function addSound(value, name) {
  const label = list.appendChild(document.createElement('label'));
  const input = label.appendChild(document.createElement('input'));
  Object.assign(input, { type: 'radio', name: 'sound', value });
  label.appendChild(document.createElement('span')).textContent = name;
  label.appendChild(document.createElement('canvas'));
}

function show() {
  form.querySelector('[value="file"]')?.parentElement.remove();
  if (settings.file) addSound('file', settings.file.name);
  document.getElementById('pick-text').textContent = text(settings.file ? 'changeFile' : 'addFile');
  for (const name of ['ring', 'speak', 'always']) form.elements[name].checked = settings[name];
  form.elements.sound.value = settings.sound;
  form.elements.volume.value = settings.volume;
  fillVolume();
}

// The filled part of the track.
function fillVolume() {
  const { volume } = form.elements;
  volume.style.setProperty('--volume', volume.value);
}

// The real sounds, drawn: how loud each slice of the first two seconds is.
const waves = {};
async function measure(sound) {
  const offline = new OfflineAudioContext(1, WAVE_SECONDS * WAVE_RATE, WAVE_RATE);
  if (sound === 'file') await scheduleFile(offline, settings.file.url, 1);
  else scheduleSound(offline, sound, 1);
  const samples = (await offline.startRendering()).getChannelData(0);
  const { offsetWidth } = form.querySelector(`[value="${sound}"] ~ canvas`);
  const count = Math.floor(offsetWidth / BAR);
  const size = samples.length / count;
  waves[sound] = Array.from({ length: count }, (_, i) =>
    samples.subarray(i * size, (i + 1) * size).reduce((max, v) => Math.max(max, Math.abs(v)), 0));
  paint(sound);
}

// While a sound plays, its bars light up from the left; otherwise those of the chosen one are lit.
function paint(sound, played = form.elements.sound.value === sound ? 1 : 0) {
  const canvas = form.querySelector(`[value="${sound}"] ~ canvas`);
  const wave = waves[sound];
  if (!canvas || !wave) return;
  const { offsetWidth: width, offsetHeight: height } = canvas;
  const scale = Math.max(2, devicePixelRatio);
  canvas.width = width * scale;
  canvas.height = height * scale;
  const pen = canvas.getContext('2d');
  pen.scale(scale, scale);
  const style = getComputedStyle(canvas);
  const [lit, unlit] = ['--accent', '--line'].map((name) => {
    canvas.style.color = `var(${name})`;
    return style.color;
  });
  const loudest = Math.max(...wave);
  wave.forEach((v, i) => {
    const bar = Math.max(1.5, height * v / loudest);
    pen.fillStyle = i < played * wave.length ? lit : unlit;
    pen.beginPath();
    pen.roundRect(i * BAR, (height - bar) / 2, 1.7, bar, 0.8);
    pen.fill();
  });
}
const paintAll = () => Object.keys(waves).forEach((sound) => paint(sound));

let running;
function listen(sound) {
  playSound({ ...settings, sound });
  cancelAnimationFrame(running);
  paintAll();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const start = performance.now();
  const step = () => {
    const played = (performance.now() - start) / 1000 / WAVE_SECONDS;
    paint(sound, Math.min(1, Math.max(0, played)));
    if (played < 1) running = requestAnimationFrame(step);
  };
  step();
}

// Only what was changed: a second settings page open elsewhere may be out of date.
function save(changed) {
  Object.assign(settings, changed);
  return chrome.storage.local.set(changed);
}

form.addEventListener('submit', (event) => event.preventDefault());
form.elements.volume.addEventListener('input', fillVolume);

form.addEventListener('change', ({ target }) => {
  if (target.type === 'checkbox') save({ [target.name]: target.checked });
  if (target.name === 'sound') save({ sound: target.value });
  if (target.name === 'volume') {
    save({ volume: Number(target.value) });
    listen(settings.sound);
  }
});

// A click also comes with the arrow keys, and on the sound already chosen, to hear it again.
list.addEventListener('click', ({ target }) => {
  if (target.name === 'sound') listen(target.value);
});

fileInput.addEventListener('change', async () => {
  const [file] = fileInput.files;
  if (!file) return;
  error.textContent = '';
  try {
    await save({ file: { name: file.name, url: await makeClip(file) }, sound: 'file' });
  } catch {
    error.textContent = text('badFile');
    return;
  } finally {
    fileInput.value = ''; // so that the same file can be chosen again
  }
  show();
  await measure('file');
  listen('file');
});

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paintAll);

(async () => {
  for (const sound of Object.keys(SOUNDS)) addSound(sound, text(sound));
  settings = await getSettings();
  show();
  for (const sound of [...Object.keys(SOUNDS), ...(settings.file ? ['file'] : [])]) measure(sound);
})();
