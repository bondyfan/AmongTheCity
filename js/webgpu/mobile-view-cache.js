// A cut across town leaves the GPU copies of both sets in the ordinary
// 120-frame cache. Let the new view touch its shared assets first, including
// alternate shadow and reflection passes. Keep source meshes and images.
export class MobileViewCache {
  cut = 0;
  advance(cache, {camera, opening}) {
    if (!opening) {
      if (this.x !== undefined) {
        this.x = this.montage = undefined;
        this.cut = 0;
      }
      return;
    }
    const {x,z} = camera.position;
    if (this.x !== undefined && (x-this.x)**2 + (z-this.z)**2 > 120**2) {
      // Only the first jump under the second video leaves the apartment.
      // Keep every incoming rehearsal, including the later station views.
      const shot = globalThis.document?.querySelector?.('.welcome-film')?.dataset.shot;
      if (!shot?.startsWith('montage-') || (shot === 'montage-1' && this.montage !== shot))
        this.cut = cache.frame;
      this.montage = shot;
    }
    this.x = x;
    this.z = z;
    if (!this.cut || cache.frame-this.cut < 8) return;
    const cut = this.cut;
    this.cut = 0;
    for (const [source, entry] of cache.items) {
      if (entry.used >= cut || entry.partial) continue;
      // Small, frequently reused props stay on the normal cache lifetime.
      if ((source.isBufferGeometry && entry.vertices?.size >= 262144) ||
          (source.isTexture && entry.texture?.width * entry.texture?.height >= 262144)) entry.free();
    }
  }
}
