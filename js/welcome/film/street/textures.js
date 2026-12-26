import { Texture, SRGBColorSpace } from 'three';
import { PEOPLE_BASE } from '../../../characters/peopleload.js';
import { retainHi, releaseHi } from '../../../characters/avatars.js';

// The mobile crowd shares a 224 px tile per adult, even at arm's length.
// Use only the two local clothing sheets, at half desktop resolution,
// retaining the bank's material and lighting hooks while they decode.
export function dress(mesh,av,mobile) {
  if (!mobile || av.hiUrl || !av.meta.atlas || !globalThis.createImageBitmap) {
    retainHi(av);
    return ()=>releaseHi(av);
  }
  const controller = new AbortController();
  const {signal} = controller;
  let map, material;
  async function detail() {
    const response = await fetch(PEOPLE_BASE+av.meta.atlas,{signal});
    if (signal.aborted || !response.ok) return;
    const image = await createImageBitmap(await response.blob(),{
      resizeWidth:896,resizeHeight:640,premultiplyAlpha:'none',
    });
    if (signal.aborted) return image.close();
    map = new Texture(image);
    map.flipY = false;
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 2;
    map.needsUpdate = true;
    const {onBeforeCompile,customProgramCacheKey} = av.material;
    material = Object.assign(av.material.clone(),{onBeforeCompile,customProgramCacheKey,map});
    mesh.material = material;
  }
  // An aborted request or unsupported decoder leaves the shared tile intact.
  detail().catch(()=>{});
  return ()=>{
    controller.abort();
    mesh.material = av.material;
    material?.dispose();
    map?.dispose();
    map?.image.close();
  };
}
