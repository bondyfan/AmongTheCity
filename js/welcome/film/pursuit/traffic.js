// The two patrols are actors, so a scheduled bus cannot see their crash.
// Clear the aerial frame without moving any vehicle or changing its route.
// stepGame can sample several times before the same synchronous city draw.
export function clearJunction(ctx, x, z) {
  return maskTraffic(ctx, car => (car.x - x)**2 + (car.z - z)**2 < 210**2);
}

export function maskTraffic(ctx, inFrame) {
  const hidden = new Set();
  function hide(mesh) {
    if (!mesh?.visible) return;
    hidden.add(mesh);
    mesh.visible = false;
  }
  function restore() {
    for (const mesh of hidden) mesh.visible = true;
    hidden.clear();
  }
  function frame() {
    if (!hidden.size) queueMicrotask(restore);
    for (const car of ctx.traffic?.cars ?? []) {
      if (inFrame(car)) hide(car.mesh);
    }
    // The fleet batches these separately. The convoy draws its own shadows.
    if (hidden.size) {
      hide(ctx.vehicles?._blobs);
      hide(ctx.vehicles?._rear?.mesh);
    }
  }
  return { frame, restore };
}
