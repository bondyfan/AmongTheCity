import { lines } from './lines.js';

export const invitation = ['remind','well','cars','drive','genius'];

// Keep both people in the car until the last reply. The audio callback may
// run during a pause, only the next active frame may advance the scene.
export function conversation(speakClip) {
  let next = 0, current, closed = false;
  return {
    step(dt) {
      if (closed) return true;
      // Interrupting the shared dialogue channel does not fire done().
      // Never strand the fare if another sound took ownership of it.
      if (current && (current.age += dt) < 14) return false;
      current?.voice?.stop();
      current = null;
      if (next === invitation.length) return true;
      const id = invitation[next++];
      const playing = current = {age:0};
      playing.voice = speakClip('dubina/m2/' + id, [[0, ...lines[id]]], {
        done: () => { if (current === playing) current = null; },
      });
      return false;
    },
    stop() {
      closed = true;
      current?.voice?.stop();
      current = null;
    },
  };
}
