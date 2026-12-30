// The swap chain image is only readable in the task that submitted it.
// Keep the camera override scoped to this draw, outside simulation and input.
const views = new WeakMap();

export function watchScene(scene, observer) {
  views.set(scene, observer);
  return () => { if (views.get(scene) === observer) views.delete(scene); };
}

function report(view, error) {
  try { view.failed(error); }
  catch (failure) { console.warn('[studio]', failure); }
}

export function drawWorld(backend, frame, active) {
  const view = active === 'webgpu' && views.get(frame.scene);
  if (!view) return backend.render(frame);
  let shot;
  try {
    shot = view.before(frame, backend.canvas);
  } catch (error) {
    report(view, error);
  }
  if (!shot) return backend.render(frame);
  try {
    backend.render(shot.frame);
  } finally {
    shot.restore();
  }
  // Errors in an encoder or preview must never trigger graphics failover.
  try { view.present(backend.canvas); }
  catch (error) { report(view, error); }
}
