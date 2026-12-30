// Used by the popup (listening, drawing) and by the page that plays the signal.
// Every sound is made here, there are no audio files. partials: [multiple of the note, loudness, seconds until it is gone];
// notes: [Hz, start in seconds, loudness]; wet: share of the room echo;
// level: makes all of them equally loud, measured with ffmpeg's ebur128.
const SOUNDS = {
  kalimba: {
    name: 'Калимба', level: 0.92, attack: 0.003, wet: 0.3,
    partials: [[1, 1, 1.1], [2, 0.12, 0.5], [5.9, 0.1, 0.06]], notes: [[587.33, 0, 1], [880, 0.16, 0.85], [739.99, 0.32, 0.9]],
  },
  marimba: {
    name: 'Маримба', level: 1.29, attack: 0.002, wet: 0.2,
    partials: [[1, 1, 0.55], [4, 0.2, 0.1], [9.6, 0.04, 0.04]], notes: [[392, 0, 0.9], [523.25, 0.1, 0.9], [783.99, 0.2, 1]],
  },
  bowl: {
    name: 'Поющая чаша', level: 0.66, attack: 0.02, wet: 0.3,
    partials: [[1, 1, 2.6], [1.006, 0.8, 2.6], [2.71, 0.3, 1.2], [2.72, 0.2, 1.2], [5.1, 0.07, 0.5]], notes: [[261.63, 0, 1]],
  },
  harp: {
    name: 'Арфа', level: 0.73, attack: 0.003, wet: 0.4,
    partials: [[1, 1, 1.2], [2, 0.4, 0.7], [3, 0.18, 0.4], [4, 0.08, 0.25]],
    notes: [[392, 0, 0.7], [493.88, 0.09, 0.75], [587.33, 0.18, 0.8], [739.99, 0.27, 0.85], [987.77, 0.36, 1]],
  },
  vibraphone: {
    name: 'Вибрафон', level: 0.69, attack: 0.004, wet: 0.35,
    partials: [[1, 1, 1.9], [1.003, 0.4, 1.9], [4, 0.14, 0.4], [10, 0.02, 0.05]], notes: [[440, 0, 1], [659.25, 0.18, 0.8]],
  },
  piano: {
    name: 'Электропиано', level: 0.98, attack: 0.004, wet: 0.25,
    partials: [[1, 1, 1.3], [2, 0.3, 0.8], [3, 0.1, 0.4], [14, 0.03, 0.05]], notes: [[329.63, 0, 0.8], [493.88, 0, 0.7], [622.25, 0.12, 0.8]],
  },
  bell: {
    name: 'Колокольчик', level: 0.91, attack: 0.002, wet: 0.35,
    partials: [[1, 1, 1.6], [2.76, 0.25, 0.6], [5.4, 0.06, 0.2]], notes: [[783.99, 0, 1], [1174.7, 0.13, 0.7]],
  },
  soft: {
    name: 'Мягкий аккорд', level: 0.65, attack: 0.03, wet: 0.45,
    partials: [[1, 1, 1.5], [1.004, 0.5, 1.5], [2, 0.12, 0.8]], notes: [[293.66, 0, 0.7], [440, 0.03, 0.8], [554.37, 0.06, 0.7], [659.25, 0.09, 0.6]],
  },
};

const ECHO_SECONDS = 1.4;

function echo(ctx) {
  const buffer = ctx.createBuffer(2, ECHO_SECONDS * ctx.sampleRate, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
  }
  const room = ctx.createConvolver();
  const dark = ctx.createBiquadFilter(); // walls take the high tones first
  dark.type = 'lowpass';
  dark.frequency.value = 3500;
  room.buffer = buffer;
  dark.connect(room);
  return { in: dark, out: room };
}

function scheduleSound(ctx, name, volume) {
  const { level, attack, wet, partials, notes } = SOUNDS[name] ?? SOUNDS.kalimba;
  const out = ctx.createGain();
  const dry = ctx.createGain();
  const room = echo(ctx);
  const roomLevel = ctx.createGain();
  roomLevel.gain.value = wet;
  out.gain.value = volume * level * 0.3;
  dry.connect(out);
  dry.connect(room.in);
  room.out.connect(roomLevel).connect(out);
  out.connect(ctx.destination);
  for (const [note, start, noteLevel] of notes) {
    for (const [multiple, loudness, decay] of partials) {
      const t = ctx.currentTime + start;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = note * multiple;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(loudness * noteLevel, t + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
      osc.connect(gain).connect(dry);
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
  playing?.gain.setTargetAtTime(0, ctx.currentTime, 0.02); // a new sound replaces the one still playing, without a crack
  playing = undefined;
  await ctx.resume();
  playing = sound === 'file' && file ? await scheduleFile(ctx, file.url, volume) : scheduleSound(ctx, sound, volume);
}
