import type { Gone, Play } from '../shared/messages.ts';
import { playSound } from '../shared/sounds.ts';

chrome.runtime.onMessage.addListener((message: Gone | Play) => {
  if (message.type === 'play') void playSound(message.choice, message.volume);
});
