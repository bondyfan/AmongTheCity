import { lines } from '../welcome/kuba/dialogue.js';
import { speak } from '../welcome/kuba/speech.js';

export function offerLine(mission, balance) {
  if (mission) return balance > 0 ? 'challenge' : 'free';
  return balance > 0 ? 'bet' : 'broke';
}

export function resultLine(outcome, stake) {
  if (outcome === 'draw') return 'draw';
  if (outcome === 'loss') return stake ? 'loss' : 'lossFree';
  if (outcome === 'forfeit') return stake ? 'forfeit' : 'forfeitFree';
  // The win has its own timed handover. Never announce an unverified result.
  return null;
}

// Keep the last sentence readable in the card after playback. The controls
// and the amounts are available even before the first sound has decoded.
export function hostQuote(quote, id, play = true) {
  function caption(_, words) {
    if (!words) return;
    const text = '„' + words + '“';
    if (quote.textContent !== text) quote.textContent = text;
  }
  caption('', lines[id][0][2]);
  if (play) return speak(id, {caption});
}
