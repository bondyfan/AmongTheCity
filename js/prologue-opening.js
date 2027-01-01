import { hospitalCall, friendCall, bankMessage } from './prologue-dialogue.js';
import { storyRecording, storyDuck } from './audio.js';
import { roofFrame } from './prologue-route.js';
import { storyClock } from './prologue-clock.js';
import { actor } from './prologue-actor.js';
import { streetScene } from './prologue-street.js';
import { ward } from './prologue-ward.js';
import { rooftop } from './prologue-roof.js';

// The film before the game: the call on the street, a few seconds at his
// daughter's bed, a black card, the roof, Vašek. One beat at a time:
//   title → ring1 → call1 → out1 → card → est → sms → step → drop → ring2 → call2 → done
// The title card is also the last of the loading: it stays black until the
// street has its cars and its traffic, so nothing arrives in front of the lens.
// E answers a ringing phone. Speech and shots are never skipped the first
// time; after a failed mission (js/story-retry.js) T ends the film at once.
const SILENT = { est: 5.2, sms: 6.2, step: 2.6, drop: 3.6, out1: 3.1, card: 3.3 };
// The cut starts on "teď spí" and comes back before the deadline.
const CUT_AT = 1.24, CUT_FOR = 6.4;
const pauses = [0, 2.45, 5.55, 9.45, 11.2];
const nurseLines = hospitalCall[2][2].split(/(?<=\.) /);

export function opening({ scene, world, player, hud, birds, lights, done, crowd = () => 0 }) {
  const act = actor(player, lights);
  const streetSet = streetScene(world, player, act);
  const roofSet = rooftop(scene, world, player, act, lights);
  const room = ward(scene, lights, roofFrame.x, world.terrain.heightAt(roofFrame.x, roofFrame.z) - 42, roofFrame.z);
  let beat = '',
    age = 0, // seconds in this beat
    line = -1,
    lineAge = 0,
    sentence = 0,
    audioTime = null,
    wait = Infinity, // pause after the voice ends
    safety = 0, // a line never holds the film for ever
    token = 0,
    voice = null,
    ring = null,
    live = true;
  // (levels are above unity on purpose: audio.js limits the story bus, and a
  // voice on the phone has to carry over the traffic)
  const music = storyRecording('roof-music', { level: 0.6, loop: true });
  storyDuck(0.75);
  const script = () => (beat === 'call1' ? hospitalCall : friendCall);
  function say(index) {
    line = index;
    lineAge = 0;
    sentence = 0;
    voice?.stop();
    const [id, who, words, role] = script()[index];
    // Keep the cut on the street until the recording starts or fails to load.
    audioTime = id === 'nurse-02' ? () => 0 : null;
    hud.say(who, id === 'nurse-02' ? nurseLines[0] : words);
    hud.phone(beat === 'call1' ? 'Nemocnice' : 'Vašek', 'Probíhá hovor');
    hud.action();
    const mine = ++token;
    wait = Infinity;
    safety = Math.max(15, words.length * 0.16);
    voice = storyRecording(id, {
      phone: role !== 'father',
      meter: role === 'father',
      level: role === 'father' ? 1.8 : 2.4,
      started: (ctx) => {
        if (live && token === mine && id === 'nurse-02') {
          const start = ctx.currentTime;
          audioTime = () => ctx.currentTime - start;
        }
      },
      end: () => {
        if (live && token === mine) wait = 0.55;
      },
      // no recording: hold the caption for as long as it takes to read
      missing: () => {
        if (!live || token !== mine) return;
        audioTime = null;
        wait = id === 'nurse-02' ? pauses.at(-1) + 2.6 : 1.3 + words.length * 0.062;
      },
    });
  }
  function enter(next) {
    beat = next;
    age = 0;
    ring?.stop();
    ring = null;
    if (room.on && next !== 'call1') room.show(false);
    if (next === 'ring1') {
      streetSet.begin();
      hud.veil(false);
    }
    if (next === 'ring1' || next === 'ring2') {
      line = -1;
      voice?.stop();
      hud.say();
      hud.phone(next === 'ring1' ? 'Nemocnice' : 'Vašek');
      hud.action('Přijmout hovor');
      ring = storyRecording('phone-ring', { level: 0.85, loop: true });
      if (next === 'ring2') birds?.scare('roof');
    } else if (next === 'call1' || next === 'call2') say(0);
    else {
      ++token;
      voice?.stop();
      hud.say();
      hud.action();
      hud.phone();
      if (next === 'card') {
        // the cut happens in the dark: a few minutes pass and he is on the roof
        hud.veil(true, 'O chvíli později', 'Kolín · střecha domu');
        storyClock.to(20 + 3 / 60);
        roofSet.begin();
      }
      if (next === 'est') hud.veil(false);
      if (next === 'sms') {
        storyRecording('phone-ring', { level: 0.4 });
        hud.phone(bankMessage[0], '', bankMessage[1]);
      }
    }
  }
  function advance() {
    const order = ['title', 'ring1', 'call1', 'out1', 'card', 'est', 'sms', 'step', 'drop', 'ring2', 'call2', 'done'];
    const next = order[order.indexOf(beat) + 1];
    if (next === 'done') {
      // he hangs up, and the roof and the two minutes are the player's
      ++token;
      voice?.stop();
      hud.say();
      hud.action();
      hud.phone();
      roofSet.handOver();
      roofSet.release();
      act.release();
      music.stop(2.3);
      storyDuck(0);
      hud.veil(false);
      hud.cinema(false);
      beat = 'done';
      done();
      return;
    }
    enter(next);
  }
  function nextLine() {
    if (line + 1 < script().length) say(line + 1);
    else advance();
  }
  storyClock.start(20);
  hud.cinema(true);
  streetSet.begin();
  // black from the very first frame, with the film's name on it
  beat = 'title';
  hud.veil(true, 'Poslední vlak', 'Kolín · 20:00', true);
  let crowded = -1,
    calm = 0;
  const onStreet = () => beat === 'ring1' || beat === 'call1' || beat === 'out1';
  const inCut = () => beat === 'call1' && line === 2 && lineAge > CUT_AT && lineAge < CUT_AT + CUT_FOR;
  return {
    get running() {
      return beat !== 'done';
    },
    use() {
      if (beat === 'done') return false;
      // E answers the phone and nothing else: nobody talks faster for a key
      if (beat === 'ring1' || beat === 'ring2') advance();
      return true;
    },
    update(dt) {
      if (beat === 'done') return;
      age += dt;
      if (beat === 'title') {
        // wait for the parked cars and the traffic to stop arriving
        const now = crowd();
        calm = now === crowded ? calm + dt : 0;
        crowded = now;
        if ((age > 3.4 && calm > 1.2) || age > 10) advance();
        return;
      }
      storyClock.flow(dt, 20 + 5 / 60);
      if (beat === 'call1' || beat === 'call2') {
        lineAge = audioTime ? audioTime() : lineAge + dt;
        if ((wait -= dt) <= 0 || (safety -= dt) <= 0) nextLine();
        const cut = inCut();
        if (cut !== room.on) {
          room.show(cut);
          if (cut) hud.phone();
          else if (beat === 'call1') hud.phone('Nemocnice', 'Probíhá hovor');
        }
        if (beat === 'call1' && line === 2) {
          const cue = pauses.findLastIndex(t => lineAge >= t);
          if (cue !== sentence) hud.say(hospitalCall[2][1], nurseLines[cue]);
          sentence = cue;
          if (cut) room.update(dt, true, lineAge - CUT_AT);
        }
      } else if (SILENT[beat]) {
        // the screen goes black a little before a silent beat hands over
        if (beat === 'out1' && age > SILENT[beat] - 1.1) hud.veil(true);
        if (age >= SILENT[beat]) advance();
      }
    },
    pose(dt) {
      if (beat === 'done') return false;
      // while the film is at her bedside he is not in it (and the two lamps are hers)
      if (room.on) return true;
      if (beat === 'title') {
        streetSet.begin();
        return true;
      }
      const speech = voice?.intensity() ?? 0;
      if (onStreet()) streetSet.pose(dt, beat === 'ring1' ? -1 : beat === 'call1' ? line : 6, speech);
      else {
        const calling = beat === 'call2';
        roofSet.pose(dt, {
          gesture: calling ? 'ear' : beat === 'sms' || (beat === 'ring2' && age > 0.9) ? 'read' : null,
          emotion: beat !== 'est',
          speech,
          // back from the edge until the bank's message, and again once
          // Vašek has named the money
          down: beat === 'card' || beat === 'est' || beat === 'sms' || (calling && line >= 7),
          face: calling && line >= 8,
        });
      }
      return true;
    },
    camera(camera, dt) {
      if (beat === 'done') return false;
      if (room.on) room.camera(camera);
      else if (onStreet() || beat === 'title') streetSet.camera(camera, dt, beat === 'call1' ? line : beat === 'out1' ? 6 : -1);
      else roofSet.camera(camera, dt, beat === 'call2' ? 'f' + line : beat === 'ring2' ? 'ring' : beat);
      return true;
    },
    // What T may do on a retry: not the title card, which is still loading.
    get skippable() {
      return beat !== 'done' && beat !== 'title';
    },
    // The whole film at once: he is on the roof, Vašek has hung up, the clock runs.
    skip() {
      if (beat === 'done' || beat === 'title') return false;
      ring?.stop();
      ring = null;
      if (room.on) room.show(false);
      storyClock.to(20 + 3 / 60);
      roofSet.begin();
      beat = 'call2'; // the last beat: advance() hands the roof over
      advance();
      return true;
    },
    // Test harness: cut straight to a beat (and a line of its call).
    seek(name, index = 0) {
      if (room.on) room.show(false);
      roofSet.release();
      if (name === 'est' || name === 'sms' || name === 'step' || name === 'drop' || name === 'ring2' || name === 'call2') {
        roofSet.begin();
        if (name === 'drop' || name === 'ring2' || name === 'call2') roofSet.pose(3);
        hud.veil(false);
      }
      enter(name);
      if (index) say(index);
      audioTime = null; // allow synchronous test seeks before audio loads
    },
    street: streetSet,
    dispose() {
      live = false;
      voice?.stop();
      ring?.stop();
      music.stop(0.4);
      storyDuck(0);
      room.dispose();
      roofSet.dispose();
      act.dispose();
    },
  };
}
