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
  // Only Vite's development server can serve the private recording.
  // A published game must never probe the local asset path.
  const track=import.meta.env?.DEV ? preloadSpeed() : null;
  const radio=button('Autorádio',()=>select(false));
  let speed,selected,decoded;
  function select(value) {
    selected=value;
    speed?.setAttribute('aria-pressed',String(value));
    radio.setAttribute('aria-pressed',String(!value));
  }
  function radioOnly() {
    speed?.remove();
    speed=null;
    radio.style.gridColumn='1 / -1';
    select(false);
  }
  root.append(radio);
  if (track) {
    speed=button('Speed',()=>select(true));
    const hint=el('small','','Načítám…');
    speed.append(hint);
    root.prepend(speed);
    select(true);
    track.bytes.then(bytes=>{
      if (!bytes) radioOnly();
      else hint.textContent='Doporučeno · start na drop';
    });
  } else radioOnly();
  const control={
    root,
    prepare() {
      // Unlock during the same user gesture for either choice. Decode the
      // full recording only when needed, in parallel with loading the city.
      try { initAudio(); } catch { return null; }
      if (!selected) return null;
      // An invitation can be cancelled while the panel stays open.
      // Decoding consumes the bytes, so reuse the first result on retry.
      decoded ??= track.decode(audioGraph(true)?.ctx).then(result=>{
        if (!result) radioOnly();
        return result;
      });
      return decoded;
    },
    close() {
      controls.delete(root);
      if (!decoded) track?.cancel();
    },
  };
  controls.set(root,control);
  return control;
}
