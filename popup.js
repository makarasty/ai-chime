const form = document.querySelector('form');
const fileInput = document.getElementById('file');
const fileName = document.getElementById('file-name');
const error = document.getElementById('error');

function show(settings) {
  form.elements.action.value = settings.action;
  form.elements.sound.value = settings.sound;
  form.elements.volume.value = settings.volume;
  fileName.textContent = settings.file ? `Свой файл: ${settings.file.name}` : 'Свой файл';
  form.querySelector('[value="file"]').disabled = !settings.file;
}

form.addEventListener('change', ({ target }) => {
  if (target === fileInput) return;
  // Only what was changed: a second settings page open elsewhere may be out of date.
  chrome.storage.local.set({ [target.name]: target.type === 'range' ? Number(target.value) : target.value });
});

fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  if (!file) return;
  error.textContent = '';
  try {
    const clip = { name: file.name, url: await makeClip(file) };
    await chrome.storage.local.set({ sound: 'file', file: clip });
  } catch {
    error.textContent = 'Этот файл не открылся как звук. Подойдут mp3, wav, ogg, m4a.';
    return;
  }
  const settings = await getSettings();
  show(settings);
  playSound(settings);
});

document.getElementById('listen').addEventListener('click', async () => playSound(await getSettings()));

getSettings().then(show);
