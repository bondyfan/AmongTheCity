import { geometryBuffers } from '../webgpu/geometry.js';

// Feed one existing static resource to the regular cache after submission.
// No alternate packing, bind groups or change to the lifetime of a draw.
export function preparePalac({cache,device,textures},approach) {
  if(!approach || approach.busy || !approach.uploads.length || !cache)return;
  const source=approach.uploads.shift();
  if(cache.items.has(source))return;
  try {
    if(source.isTexture)textures.map(cache,source);
    else geometryBuffers(device,cache.get(source),source);
  } catch (error) {
    cache.items.get(source)?.free();
    approach.uploads.length=0;
    console.warn('Palác preload skipped',error);
  }
}
