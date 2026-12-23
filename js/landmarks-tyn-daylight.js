// Local daylight on the Old Town masonry. updateSky supplies fresh light and
// air values immediately before the Old Town layers on every simulation step.
import { climate } from './climate.js';
import { airFogUniforms } from './heightfog.js';

export function squareDaylight(scene) {
  const sun = scene.children.find(o => o.isDirectionalLight);
  const sky = scene.children.find(o => o.isHemisphereLight);
  const air = airFogUniforms().atcFogAir.value;
  return (night, blend, dir) => {
    if (!sky || !sun) return 0;
    dir.subVectors(sun.position, sun.target.position).normalize();
    const clear = 1 - Math.max(climate.fog, climate.cloud, climate.snow);
    const light = (1 - night) * blend * clear * Math.min(1, sun.intensity * .6);
    if (light <= 0) return 0;
    // Narrow streets receive less diffuse sky and warm light reflected off
    // the ground. Keep a little more blue in the shadow of each capital.
    sky.intensity *= 1 - .27 * light;
    sky.color.r *= 1 - .16 * light;
    sky.color.g *= 1 - .06 * light;
    sky.color.b *= 1 + .09 * light;
    sky.groundColor.multiplyScalar(1 - .25 * light);
    const grazing = Math.max(0, 1 - dir.y);
    sun.color.g *= 1 - .065 * grazing * light;
    sun.color.b *= 1 - .19 * grazing * light;
    // The panorama covers the last row of detailed buildings. The actual
    // streaming wall still ends at its normal distance, even on a short view.
    air[0] *= 1 - .38 * light;
    // At a corner of the square streaming window the ray is longer by up
    // to sqrt(2). Keep plaster from washing out before the overlap starts.
    const fog=scene.fog;
    if (fog?.isFog) fog.near += (fog.far-fog.near)*.62*light;
    return light;
  };
}
