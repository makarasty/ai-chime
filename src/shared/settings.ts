import { isSound, type SoundName } from './sounds.ts';

export interface Settings {
  /** Play a sound. */
  ring: boolean;
  /** Press the site's read-aloud button. */
  speak: boolean;
  /** Also when the chat is open in front of the user. */
  always: boolean;
  sound: SoundName | 'file';
  volume: number;
  /** The user's own sound: its first seconds, as a data URL. */
  file: { name: string; url: string } | null;
}

export const DEFAULTS: Settings = {
  ring: true,
  speak: false,
  always: true,
  sound: 'kalimba',
  volume: 0.6,
  file: null,
};

export async function getSettings(): Promise<Settings> {
  const settings = await chrome.storage.local.get<Settings>({ ...DEFAULTS });
  // A sound saved by another version may be gone by now.
  const known = settings.sound === 'file' ? settings.file !== null : isSound(settings.sound);
  return known ? settings : { ...settings, sound: DEFAULTS.sound };
}
