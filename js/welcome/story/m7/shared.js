import { lines as originals } from './lines.js';
import { bridgeLines } from './bridge-lines.js';

const lines = { ...originals, ...bridgeLines };

export function resources() {
  const handles = [];
  return {
    own(fn) { handles.push(fn); },
    clear() {
      while (handles.length) {
        try { handles.pop()(); }
        catch (error) { console.warn('[M7] úklid',error); }
      }
    },
  };
}

export function dialogue(mission) {
  let voice, current, queue = [];
  function update(dt = 0) {
    // Another conversation can stop the shared voice channel without
    // delivering its end callback. Allow time for loading and subtitles.
    if (current && (current.age += dt) > 20) {
      current = null;
      voice?.stop();
    }
    if (current || !queue.length) return;
    const id = queue.shift();
    const line = current = {id, who:lines[id][0], age:0};
    voice = mission.say(id,...lines[id],() => {
      if (current === line) current = null;
    });
  }
  function stop() {
    queue = [];
    current = null;
    voice?.stop();
    voice = null;
  }
  return {
    play(...ids) { stop(); queue = ids; update(); },
    update, stop,
    get line() { return current; },
    get idle() { return !current && !queue.length; },
  };
}
