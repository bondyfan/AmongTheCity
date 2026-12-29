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

const interval = 6500;

export function startArtwork(host) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const still = () => motion.matches || navigator.connection?.saveData;
  let next = 0, current, staged, timer, stopped = false, generation = 0;
  let due = 0;

  async function prepare(id) {
    for (let tries = 0; tries < scenes.length; tries++) {
      if (id !== generation) return;
      const [style, backdrop, subject] = scenes[next];
      next = (next + 1) % scenes.length;
      const back = layer(backdrop, 'backdrop');
      const front = layer(subject, 'subject');
      const ready = front.decode().then(() => true, () => false);
      try { await back.decode(); } catch { continue; }
      if (id !== generation) return;
      const scene = document.createElement('div');
      scene.className = 'loading-scene loading-' + style;
      scene.append(back);
      if (!current) {
        host.append(scene);
        ready.then(ok => {
          if (ok && current === scene && !stopped) scene.append(front);
        });
        current = scene;
        schedule();
        return;
      }

      // Decode both layers before the transition. A delayed opacity animation
      // can run on the compositor even while the world occupies the JS thread.
      const cutout = await ready;
      if (id !== generation || document.hidden || still()) return;
      if (cutout) scene.append(front);
      staged = scene;
      const delay = Math.max(0, due - performance.now());
      const finish = () => {
        if (id !== generation) return;
        current.remove();
        current = scene;
        staged = null;
        schedule(1000);
      };
      if (scene.getAnimations) {
        scene.style.setProperty('--blend-delay', delay + 'ms');
        host.append(scene);
        const blend = scene.getAnimations().find(a => a.animationName === 'loading-blend');
        if (blend) {
          blend.finished.then(finish, finish);
          return;
        }
        finish();
      } else {
        // The native host blends the two decoded layers when the node changes.
        timer = setTimeout(() => {
          if (id !== generation) return;
          host.append(scene);
          finish();
        }, delay);
      }
      return;
    }
  }

  function schedule(elapsed = 0) {
    if (stopped || document.hidden || (current && still())) return;
    if (!current) return void prepare(generation);
    due = performance.now() + interval - elapsed;
    const id = generation;
    timer = setTimeout(() => prepare(id), 750);
  }
  function reset() {
    generation++;
    clearTimeout(timer);
    staged?.remove();
    staged = null;
    schedule();
  }
  document.addEventListener('visibilitychange', reset);
  motion.addEventListener('change', reset);
  schedule();
  return () => {
    stopped = true;
    reset();
    document.removeEventListener('visibilitychange', reset);
    motion.removeEventListener('change', reset);
  };
}
