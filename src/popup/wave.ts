import { scheduleFile, scheduleSound, type SoundName } from '../shared/sounds.ts';

export const WAVE_SECONDS = 2;
const WAVE_RATE = 8000;
const BAR = 3; // px from one bar to the next

/** The real sound, measured: how loud each slice of its first two seconds is. `file` is the data URL of the user's own. */
export async function measure(sound: SoundName | { file: string }, width: number): Promise<number[]> {
  const offline = new OfflineAudioContext(1, WAVE_SECONDS * WAVE_RATE, WAVE_RATE);
  if (typeof sound === 'string') scheduleSound(offline, sound, 1);
  else await scheduleFile(offline, sound.file, 1);
  const samples = (await offline.startRendering()).getChannelData(0);
  const count = Math.floor(width / BAR);
  const size = samples.length / count;
  return Array.from({ length: count }, (_, i) =>
    samples.subarray(i * size, (i + 1) * size).reduce((max, v) => Math.max(max, Math.abs(v)), 0),
  );
}

/** Draws the bars; the share of them that was `played` is lit. */
export function paint(canvas: HTMLCanvasElement, wave: number[], played: number): void {
  const pen = canvas.getContext('2d');
  if (!pen) return;
  const { offsetWidth: width, offsetHeight: height } = canvas;
  const scale = Math.max(2, devicePixelRatio);
  canvas.width = width * scale;
  canvas.height = height * scale;
  pen.scale(scale, scale);
  // The canvas knows no CSS variables, so its own computed colour tells what they are in the present theme.
  const style = getComputedStyle(canvas);
  const colour = (name: string): string => {
    canvas.style.color = `var(${name})`;
    return style.color;
  };
  const lit = colour('--accent');
  const unlit = colour('--line');
  const loudest = Math.max(...wave);
  wave.forEach((v, i) => {
    const bar = Math.max(1.5, (height * v) / loudest);
    pen.fillStyle = i < played * wave.length ? lit : unlit;
    pen.beginPath();
    pen.roundRect(i * BAR, (height - bar) / 2, 1.7, bar, 0.8);
    pen.fill();
  });
}
