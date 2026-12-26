import { el } from '../panel.js';
import { audioGraph, initAudio } from '../audio.js';
import { preloadSpeed } from './speed.js';

// Incoming invitations reuse a picker that is already on screen, including
// its in-flight download and the user's current selection.
const controls=new WeakMap();
export const musicAt=root=>controls.get(root);

export function musicChoice(button) {
  const root=el('div','db-music');
  root.setAttribute('role','group');
  root.setAttribute('aria-label','Hudba k závodu');
  const speed=button('Speed',()=>select(true));
  const radio=button('Autorádio',()=>select(false));
  const hint=el('small','','Doporučeno · start na drop');
  speed.append(hint);
  root.append(speed,radio);
  let selected=true,started=false;
  function select(value) {
    selected=value;
    speed.setAttribute('aria-pressed',String(value));
    radio.setAttribute('aria-pressed',String(!value));
  }
  select(true);
  const track=preloadSpeed();
  track.bytes.then(bytes=>{
    if (!bytes) hint.textContent='Nedostupná · zazní rádio';
  });
  const control={
    root,
    prepare() {
      // Unlock during the same user gesture for either choice. Decode the
      // full recording only when needed, in parallel with loading the city.
      try { initAudio(); } catch { return null; }
      if (!selected) return null;
      started=true;
      return track.decode(audioGraph(true)?.ctx);
    },
    close() {
      controls.delete(root);
      if (!started) track.cancel();
    },
  };
  controls.set(root,control);
  return control;
}
