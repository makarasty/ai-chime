// Makes a short clip of the user's own file once, when it is chosen: decoding a whole song at every answer takes seconds.
const CLIP_SECONDS = 8;
const CLIP_PEAK = 0.5; // the built-in sounds peak at 0.4-0.6
const CLIP_RATE = 44100;

export async function makeClip(file: File): Promise<string> {
  const song = await new OfflineAudioContext(1, 1, CLIP_RATE).decodeAudioData(await file.arrayBuffer());
  const seconds = Math.min(song.duration, CLIP_SECONDS);
  const mix = new OfflineAudioContext(1, Math.ceil(seconds * CLIP_RATE), CLIP_RATE);
  const source = mix.createBufferSource();
  const fade = mix.createGain();
  source.buffer = song;
  if (song.duration > CLIP_SECONDS) {
    fade.gain.setValueAtTime(1, CLIP_SECONDS - 1);
    fade.gain.linearRampToValueAtTime(0, CLIP_SECONDS);
  }
  source.connect(fade).connect(mix.destination);
  source.start();
  const samples = (await mix.startRendering()).getChannelData(0);
  const peak = samples.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
  if (peak < 0.001) throw new Error('silent');
  return wavUrl(samples.map((v) => (v * CLIP_PEAK) / peak));
}

function wavUrl(samples: Float32Array): Promise<string> {
  const bytes = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at: number, value: string): void => {
    for (let i = 0; i < value.length; i++) bytes.setUint8(at + i, value.codePointAt(i) ?? 0);
  };
  text(0, 'RIFF');
  bytes.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVEfmt ');
  bytes.setUint32(16, 16, true); // size of this block
  bytes.setUint16(20, 1, true); // plain samples
  bytes.setUint16(22, 1, true); // one channel
  bytes.setUint32(24, CLIP_RATE, true);
  bytes.setUint32(28, CLIP_RATE * 2, true);
  bytes.setUint16(32, 2, true);
  bytes.setUint16(34, 16, true);
  text(36, 'data');
  bytes.setUint32(40, samples.length * 2, true);
  samples.forEach((v, i) => {
    bytes.setInt16(44 + i * 2, v * 32767, true);
  });
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => {
      if (typeof reader.result === 'string') resolve(reader.result);
    });
    reader.addEventListener('error', () => {
      reject(reader.error ?? new Error('not read'));
    });
    reader.readAsDataURL(new Blob([bytes], { type: 'audio/wav' }));
  });
}
