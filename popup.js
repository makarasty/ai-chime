const form = document.querySelector('form');
const fileInput = document.getElementById('file');
const error = document.getElementById('error');
const WAVE_SECONDS = 2;
const WAVE_RATE = 8000;

function show({ action, sound, volume, file }) {
  form.elements.action.value = action;
  form.elements.sound.value = sound;
  form.elements.volume.value = volume;
  fillVolume();
  document.getElementById('speak-note').hidden = action !== 'speak';
  document.getElementById('own').hidden = !file;
  document.getElementById('file-name').textContent = file?.name ?? '';
  document.getElementById('pick-text').textContent = file ? 'Выбрать другой файл' : 'Выбрать свой файл';
}

// The filled part of the track.
function fillVolume() {
  const { volume } = form.elements;
  volume.style.setProperty('--volume', volume.value);
}

// The real sound, drawn: the loudest moment of each of 56 slices of its first two seconds.
async function drawWave(sound, file) {
  const ctx = new OfflineAudioContext(1, WAVE_SECONDS * WAVE_RATE, WAVE_RATE);
  if (sound === 'file') await scheduleFile(ctx, file.url, 1);
  else scheduleSound(ctx, sound, 1);
  const samples = (await ctx.startRendering()).getChannelData(0);
  const size = samples.length / 56;
  const slices = Array.from({ length: 56 }, (_, i) =>
    samples.subarray(i * size, (i + 1) * size).reduce((max, v) => Math.max(max, Math.abs(v)), 0));
  const loudest = Math.max(...slices);

  const canvas = form.querySelector(`[value="${sound}"] ~ canvas`);
  const pen = canvas.getContext('2d');
  const scale = Math.max(2, devicePixelRatio);
  canvas.width = 168 * scale;
  canvas.height = 30 * scale;
  pen.scale(scale, scale);
  pen.fillStyle = getComputedStyle(canvas).color;
  slices.forEach((v, i) => {
    const height = Math.max(1.5, 28 * v / loudest);
    pen.beginPath();
    pen.roundRect(i * 3, 15 - height / 2, 1.7, height, 0.8);
    pen.fill();
  });
}

async function draw() {
  const { file } = await getSettings();
  await Promise.all(['bell', 'marimba', 'soft', ...(file ? ['file'] : [])].map((sound) => drawWave(sound, file)));
}

form.elements.volume.addEventListener('input', fillVolume);
form.addEventListener('submit', (event) => event.preventDefault());

form.addEventListener('change', async ({ target }) => {
  if (target === fileInput) return;
  // Only what was changed: a second settings page open elsewhere may be out of date.
  await chrome.storage.local.set({ [target.name]: target.type === 'range' ? Number(target.value) : target.value });
  const settings = await getSettings();
  show(settings);
  if (target.name === 'volume') playSound(settings);
  if (target.name === 'sound') draw();
});

// A click also comes with the arrow keys, and on the sound already chosen, to hear it again.
form.addEventListener('click', async ({ target }) => {
  if (target.name === 'sound') playSound({ ...await getSettings(), sound: target.value });
});

fileInput.addEventListener('change', async () => {
  const [file] = fileInput.files;
  if (!file) return;
  error.textContent = '';
  try {
    const clip = { name: file.name, url: await makeClip(file) };
    await chrome.storage.local.set({ sound: 'file', file: clip });
  } catch {
    error.textContent = 'Этот файл не открылся как звук. Подойдут mp3, wav, ogg, m4a.';
    return;
  } finally {
    fileInput.value = ''; // so that the same file can be chosen again
  }
  const settings = await getSettings();
  show(settings);
  draw();
  playSound(settings);
});

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', draw);
getSettings().then(show).then(draw);
