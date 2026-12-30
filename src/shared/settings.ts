import type { Host } from './sites.ts';
import { isSound, type SoundName } from './sounds.ts';

export interface Choice {
  sound: SoundName | 'file';
  /** The user's own sound: its first seconds, as a data URL. */
  file: { name: string; url: string } | null;
}

/** The choice here is the one for all sites. */
export interface Settings extends Choice {
  /** Play a sound. */
  ring: boolean;
  /** Press the site's read-aloud button. */
  speak: boolean;
  /** Also when the chat is open in front of the user. */
  always: boolean;
  volume: number;
  /** The sites that have a sound of their own. */
  sites: Partial<Record<Host, Choice>>;
}

export const DEFAULTS: Settings = {
  ring: true,
  speak: false,
  always: true,
  sound: 'kalimba',
  volume: 0.6,
  file: null,
  sites: {},
};

export const getSettings = (): Promise<Settings> => chrome.storage.local.get<Settings>({ ...DEFAULTS });

/** What a site rings with. A sound saved by another version may be gone by now. */
export function choiceFor({ sites, sound, file }: Settings, host?: Host): Choice {
  const usable = (choice: Choice): boolean => (choice.sound === 'file' ? choice.file !== null : isSound(choice.sound));
  const own = host === undefined ? undefined : sites[host];
  if (own && usable(own)) return own;
  const common = { sound, file };
  return usable(common) ? common : { sound: DEFAULTS.sound, file: null };
}
