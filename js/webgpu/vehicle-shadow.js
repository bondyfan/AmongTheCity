// On alternate-frame shadow updates, keep a clean depth map of the street.
// Drawing the car over its own previous depth would leave a second silhouette
// on the road and put its roof's old shadow across the rear window.
export class VehicleShadow {
  casters = [];
  parts = new Set();
  pools = new Set();
  root = null;
  skipped = false;

  prepare(car, skipped) {
    // The first skipped frame starts the split. Keep it through the next
    // scheduled refresh so subsequent skips can reuse that street depth.
    const split = skipped || this.skipped;
    this.skipped = skipped;
    const previous = this.root;
    this.root = split && car?.mesh?.userData?.lod &&
      (Math.abs(car.speed) > .1 || Math.abs(car._lat) > .1) ? car.mesh : null;
    this.casters.length = 0;
    this.parts.clear();
    this.pools.clear();
    if (this.root) {
      this.root.traverseVisible(o => { if (o.castShadow) this.parts.add(o); });
      // Instanced wheels share vertex attributes with the individual meshes.
      // Refresh their whole pool, including when a damaged wheel rejoins it.
      for (const m of this.root.userData.members ?? []) {
        if (this.parts.has(m.node)) this.pools.add(m.spec.geo.attributes.position);
      }
    }
    return this.root !== previous;
  }

  includes(o) {
    return !!this.root && (this.parts.has(o) ||
      (!!o.isInstancedMesh && this.pools.has(o.geometry.attributes.position)));
  }
}
