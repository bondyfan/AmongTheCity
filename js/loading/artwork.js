// The original four compositions each have a background and a cutout.
// Keep only the current scene and its successor in memory.
const scenes = [
  ['platform', 'kolin', 'traveller'],
  ['tramstop', 'mala-strana', 'tram'],
  ['forecourt', 'pardubice', 'estate'],
  ['riverside', 'naplavka', 'courier'],
];

function layer(name, role) {
  const image = new Image();
  image.className = 'loading-' + role;
  image.alt = '';
  image.decoding = 'async';
  image.fetchPriority = 'low';
  image.src = '/assets/loading/' + name + '.webp';
  return image;
}

export function startArtwork(host) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let next = 0, current, timer, stopped = false, decoding = false;
  const still = () => motion.matches || navigator.connection?.saveData;
  const paused = () => stopped || document.hidden || (current && still());

  function schedule() {
    clearTimeout(timer);
    if (decoding || paused()) return;
    if (current) timer = setTimeout(advance, 6500);
    else advance();
  }

  async function advance() {
    for (let tries = 0; tries < scenes.length && !paused(); tries++) {
      const [style, backdrop, subject] = scenes[next];
      next = (next + 1) % scenes.length;
      const back = layer(backdrop, 'backdrop');
      const front = layer(subject, 'subject');
      const ready = front.decode().then(() => true, () => false);
      decoding = true;
      try { await back.decode(); }
      catch { continue; }
      finally { decoding = false; }
      if (paused()) return;
      const scene = document.createElement('div');
      scene.className = 'loading-scene loading-' + style;
      scene.append(back);
      ready.then(ok => {
        if (ok && !stopped && current === scene) scene.append(front);
      });

      const previous = current;
      current = scene;
      host.append(scene);
      if (previous) {
        const blend = scene.getAnimations?.().find(a => a.animationName === 'loading-blend');
        const remove = () => previous.remove();
        if (blend) blend.finished.then(remove, remove);
        else remove();
      }
      schedule();
      return;
    }
    // Missing illustrations must never prevent starting the game.
  }

  document.addEventListener('visibilitychange', schedule);
  motion.addEventListener('change', schedule);
  schedule();
  return () => {
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', schedule);
    motion.removeEventListener('change', schedule);
  };
}
