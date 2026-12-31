// onStars lasts for the whole game. Keep just one listener per wanted
// system, and drop each mission's callback when that attempt ends.
const watchers = new WeakMap();
function subscribers(wanted) {
  if (!wanted?.onStars) return;
  let active = watchers.get(wanted);
  if (!active) {
    active = new Set();
    watchers.set(wanted,active);
    wanted.onStars(stars => {
      if (stars > 0) for (const catchStar of active) catchStar();
    });
  }
  return active;
}

export function watchPolice(wanted, fail) {
  const active = subscribers(wanted);
  let caught = false, disposed = false;
  function catchStar() {
    if (caught) return;
    caught = true;
    // A crime can be reported while the world is iterating over vehicles.
    // Defer removal until that step ends, even if the game is now paused.
    queueMicrotask(check);
  }
  function dispose() {
    disposed = true;
    active?.delete(catchStar);
  }
  function check() {
    // Also cover a restored pursuit and callbacks before the microtask.
    if (disposed || (!caught && (wanted?.stars?.() ?? 0) < 1)) return false;
    dispose();
    fail();
    return true;
  }
  active?.add(catchStar);
  return { check, dispose };
}
