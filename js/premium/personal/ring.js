import { playRecording } from '../../audio.js';

// These are existing local effects on the same volume bus as the original call.
// Leave a pause between short rings instead of looping a horn continuously.
export function ringtone(id, repeat, play = playRecording) {
  if (id === 'quiet') return { stop() {} };
  const bell = id === 'bell', horn = id === 'horn';
  if (!bell && !horn) return play('story/phone-ring', { level: .58, loop: repeat });
  let active, timer, stopped = false;
  function start() {
    if (stopped) return;
    active = play(bell ? 'station_bell' : 'car_horn_double', {
      level: bell ? .42 : .22,
      end() { if (repeat && !stopped) timer = setTimeout(start, 1400); },
      missing() {
        if (!stopped) active = play('story/phone-ring', { level: .58, loop: repeat });
      },
    });
  }
  start();
  return { stop() {
    stopped = true;
    clearTimeout(timer);
    active?.stop();
  } };
}
