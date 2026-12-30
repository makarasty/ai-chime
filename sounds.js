// Used by both the popup (the Listen button) and the offscreen page.
// A note is [frequency Hz, start s, decay s]; partials are [multiple of the frequency, loudness].
const SOUNDS = {
  bell: { attack: 0.005, partials: [[1, 1], [2, 0.35], [3.01, 0.12]], notes: [[659.25, 0, 1.1], [987.77, 0.14, 1.5]] },
  marimba: { attack: 0.003, partials: [[1, 1], [3.9, 0.18]], notes: [[523.25, 0, 0.35], [659.25, 0.11, 0.35], [783.99, 0.22, 0.6]] },
  soft: { attack: 0.12, partials: [[1, 1], [2, 0.15]], notes: [[440, 0, 1.6], [554.37, 0.08, 1.6], [659.25, 0.16, 1.8]] },
};

function scheduleSound(ctx, name, volume) {
  const { attack, partials, notes } = SOUNDS[name] ?? SOUNDS.bell;
  const out = ctx.createGain();
  out.gain.value = volume * 0.3; // three overlapping notes with partials stay below clipping
  out.connect(ctx.destination);
  for (const [freq, start, decay] of notes) {
    for (const [multiple, loudness] of partials) {
      const t = ctx.currentTime + start;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq * multiple;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(loudness, t + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
      osc.connect(gain).connect(out);
      osc.start(t);
      osc.stop(t + attack + decay);
    }
  }
  return out;
}

async function scheduleFile(ctx, url, volume) {
  const source = ctx.createBufferSource();
  const out = ctx.createGain();
  source.buffer = await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
  out.gain.value = volume;
  source.connect(out).connect(ctx.destination);
  source.start();
  return out;
}

let ctx;
let playing;
async function playSound({ sound, volume, file }) {
  ctx ??= new AudioContext();
  await ctx.resume();
  const next = sound === 'file' && file ? await scheduleFile(ctx, file.url, volume) : scheduleSound(ctx, sound, volume);
  playing?.disconnect(); // a new sound replaces the one still playing
  playing = next;
}
