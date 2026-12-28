// The avenue releases its materials when the camera leaves for the building
// site. Its second pair of 2K uploads used to block the first close-up for
// 160 ms. Keep just the two decoded images, never the transient materials.
export function paving(ctx) {
  let closed = false, requested, decoding = false, applied = false;
  const ready = new Map(), borrowed = [];
  async function decode(image) {
    try {
      const bitmap = await createImageBitmap(image, {premultiplyAlpha:'none'});
      if (closed) bitmap.close();
      else ready.set(image.src, bitmap);
    } catch { /* The original image is always a valid fallback. */ }
  }
  function request(covered) {
    if (!closed && (covered ? !decoding : ready.size && !applied)) requested = covered;
  }
  function render() {
    if (closed || requested == null) return;
    const covered = requested;
    requested = null;
    // Called after the city binds the road variants, before the first
    // WebGPU draw. All avenue chunks use the same pair of uniforms.
    let maps;
    for (const key of ['12,-6', '13,-6', '11,-6']) {
      ctx.world.built?.get(key)?.traverse?.(o => {
        const road = o.material?.userData?.roadMaps;
        if (road?.granite?.value && road.facets?.value) maps = road;
      });
      if (maps) break;
    }
    if (!maps) return;
    if (covered) decoding = true;
    else applied = true;
    for (const {value: map} of [maps.granite, maps.facets]) {
      const image = map.image;
      if (!image?.src || !image.naturalWidth || image.width > 2048 || image.height > 2048) continue;
      if (covered) {
        decode(image);
        continue;
      }
      const bitmap = ready.get(image.src);
      if (!bitmap || bitmap.width !== image.width || bitmap.height !== image.height) continue;
      borrowed.push({map, image, bitmap});
      map.image = bitmap;
    }
  }
  function dispose() {
    closed = true;
    for (const {map, image, bitmap} of borrowed) {
      if (map.image !== bitmap) continue;
      map.image = image;
      const entry = ctx.filmCache?.()?.items.get(map);
      if (entry?.image === bitmap) entry.image = image;
    }
    borrowed.length = 0;
    for (const bitmap of ready.values()) bitmap.close();
    ready.clear();
  }
  return { request, render, dispose };
}
