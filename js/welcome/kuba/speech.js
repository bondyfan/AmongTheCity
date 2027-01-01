import { playRecording, storyDuck, warmSounds } from '../../audio.js';
import { getSettings } from '../../settings.js';
import { lines } from './dialogue.js';

const bank = id => 'dubina/mise/' + id;
const voiced = () => getSettings().chatVoice !== false && getSettings().volume > 0;
export function warmSpeech(...ids) {
  if (voiced()) warmSounds(ids.flat().map(bank), true);
}

function subtitle() {
  let box, name, line;
  return (who, words) => {
    if (!words) { box?.remove(); box = null; return; }
    if (!box) {
      box = document.createElement('div');
      box.className = 'kb-subtitle';
      box.setAttribute('role','status');
      box.setAttribute('aria-atomic','true');
      name = document.createElement('b');
      line = document.createElement('span');
      box.append(name, line);
      document.body.append(box);
    }
    name.textContent = who;
    line.textContent = words;
  };
}

// A connected phone, a passenger and the organizer share a single voice.
// A stale owner may release its own line, never a later one.
export function dialogueChannel(play, duck, enabled) {
  let current;
  function say(name, cues, { caption = subtitle(), done, level = 1.15, transient = false, meter = false } = {}) {
    current?.stop();
    const handle = current = { stop: () => finish(false) };
    let clip, timer, audible = false, begun = false;
    // Zero during decode, pauses in speech or cancellation. Only a
    // caption-only take needs the actor's simulated syllables (null).
    if (meter) handle.intensity = () => current !== handle || !begun ? 0 : audible ? clip.intensity() : null;
    function finish(natural) {
      if (current !== handle) return;
      current = null;
      clearTimeout(timer);
      if (!natural) clip?.stop();
      if (audible) duck(0);
      caption('', '');
      if (natural) done?.();
    }
    // Time cues from the actual audio start. Suspending the audio context
    // pauses its clock too. A missing file still gives a readable take.
    function begin(clock) {
      if (current !== handle || begun) return;
      begun = true;
      clearTimeout(timer);
      if (clock) {
        audible = true;
        duck(.72);
      } else {
        clip?.stop();
      }
      const now = clock ? () => clock.currentTime : () => performance.now() / 1000;
      const start = now();
      const last = cues.at(-1);
      const duration = last ? last[0] + Math.max(1.9, last[2].length / 14) : 1;
      let index = 0;
      function tick() {
        if (current !== handle) return;
        // Browser timers round to milliseconds. A cue at exactly one
        // second must not get deferred by a floating point rounding error.
        const t = now() - start + .001;
        if (!clock && t >= duration) return finish(true);
        const previous = index;
        while (index < cues.length && cues[index][0] <= t) index++;
        if (index > previous) caption(cues[index - 1][1], cues[index - 1][2]);
        const next = cues[index]?.[0] ?? (clock ? null : duration);
        if (next != null) timer = setTimeout(tick, Math.max(10, (next - t) * 1000));
      }
      tick();
    }
    if (enabled()) {
      timer = setTimeout(begin, 2400);
      clip = play(name, { level, transient, meter, started: begin, end: () => finish(true), missing: () => begin() });
    } else begin();
    return handle;
  }
  return { say, stop: () => current?.stop(), active: () => !!current };
}

const channel = dialogueChannel(playRecording, storyDuck, voiced);
export const speakClip = channel.say;
export const speak = (id, {take = id, ...opts} = {}) => speakClip(bank(take), lines[take], opts);
export const stopSpeech = channel.stop;
export const isSpeaking = channel.active;
