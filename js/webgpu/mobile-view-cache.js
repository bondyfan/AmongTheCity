// A cut across town leaves the GPU copies of both sets in the ordinary
// 120-frame cache. Let the new view touch its shared assets first, including
// alternate shadow and reflection passes. Keep source meshes and images.
export class MobileViewCache {
  cut = 0;
  advance(cache, {camera, opening}) {
    if (!opening) {
      if (this.x !== undefined) {
        this.x = undefined;
        this.cut = 0;
      }
      return;
    }
    const {x,z} = camera.position;
    if (this.x !== undefined && (x-this.x)**2 + (z-this.z)**2 > 120**2) {
      // The middle video crosses from the flat to the junction, then to
      // the avenue and the square. Each crossing has a separate working
      // set. The other videos stay around the station for the next shot.
      const shot = globalThis.document?.querySelector?.('.welcome-film')?.dataset.shot;
      // Make room before the next large upload. A second pass after the
      // cut covers assets still used by the outgoing view on its last frame.
      // If the decoder stops early, the camera can first cross town
      // on the live Palác shot instead of during its covered rehearsal.
      if (shot === 'montage-1' || shot === 'palac') this.retire(cache, cache.frame - 30);
      if (!shot?.startsWith('montage-') || shot === 'montage-1')
        this.cut = cache.frame;
    }
    this.x = x;
    this.z = z;
    if (!this.cut || cache.frame-this.cut < 8) return;
    this.retire(cache, this.cut);
    this.cut = 0;
  }
  retire(cache, cut, keep) {
    for (const [source, entry] of cache.items) {
      if (entry.used >= cut || entry.partial) continue;
      if (keep && (keep.has(source) || keep.has(entry.texture))) continue;
      // Small, frequently reused props stay on the normal cache lifetime.
      if ((source.isBufferGeometry && entry.vertices?.size >= 262144) ||
          (source.isTexture && entry.texture?.width * entry.texture?.height >= 262144)) entry.free();
    }
  }
}
