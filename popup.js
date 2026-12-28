const form = document.querySelector('form');
const fileInput = document.getElementById('file');
const fileName = document.getElementById('file-name');
const error = document.getElementById('error');
const MAX_FILE = 5 * 1024 * 1024; // chrome.storage.local holds 10 MB, and base64 adds a third

function show(settings) {
  form.elements.action.value = settings.action;
  form.elements.sound.value = settings.sound;
  form.elements.volume.value = settings.volume;
  fileName.textContent = settings.file ? `Свой файл: ${settings.file.name}` : 'Свой файл';
  form.querySelector('[value="file"]').disabled = !settings.file;
}

form.addEventListener('change', async (event) => {
  if (event.target === fileInput) return;
  const { action, sound, volume } = form.elements;
  await chrome.storage.local.set({ action: action.value, sound: sound.value, volume: Number(volume.value) });
});

fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  if (!file) return;
  error.textContent = '';
  if (file.size > MAX_FILE) {
    error.textContent = 'Файл больше 5 МБ, возьмите короче.';
    return;
  }
  const url = await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(file);
  });
  const { volume } = await getSettings();
  try {
    await playSound({ sound: 'file', volume, file: { url } });
  } catch {
    error.textContent = 'Браузер не смог проиграть этот файл.';
    return;
  }
  await chrome.storage.local.set({ sound: 'file', file: { name: file.name, url } });
  show(await getSettings());
});

document.getElementById('listen').addEventListener('click', async () => playSound(await getSettings()));

getSettings().then(show);
