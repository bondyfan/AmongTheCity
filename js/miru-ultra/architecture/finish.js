import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, RepeatWrapping, Vector3
} from 'three';
import { surfaces } from './surfaces.js';
import { ZINC, LAMP } from './masonry.js';

// Mip-filtered noise in wall coordinates. The return around an opening and
// the adjoining lintel share the same patch of plaster, even on a split lot.
export function finishes() {
  const size = 128, bytes = new Uint8Array(size*size*4);
  let seed = 449781;
  for (let i=0; i<bytes.length; i++) {
    seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
    bytes[i] = seed >>> 24;
  }
  const grain = new DataTexture(bytes,size,size);
  grain.generateMipmaps = true;
  grain.minFilter = LinearMipmapLinearFilter;
  grain.magFilter = LinearFilter;
  grain.wrapS = grain.wrapT = RepeatWrapping;
  grain.needsUpdate = true;

  const weather = new Vector3();
  const material = new MeshStandardMaterial({vertexColors:true, roughness:.88});
  material.userData.avenueFacade = true;
  material.onBeforeCompile = shader => {
    shader.uniforms.uMortar = {value:grain};
    shader.uniforms.uStreetAir = {value:weather};
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 surface, profile;
        varying vec4 vSurface, vProfile;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSurface = surface; vProfile = profile * .001;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec4 vSurface, vProfile;
        uniform sampler2D uMortar;
        uniform vec3 uStreetAir;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${surfaces}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        // Small-scale changes to the light-facing surface diminish with
        // the mip level. Keep the geometric normal on distant silhouettes.
        vec3 bump = mat3(viewMatrix) * (grit.xyz + .52*fleck.zxy);
        normal = normalize(normal + relief * (1.-coat) * (bump - normal*dot(bump,normal))
          * (1.-smoothstep(.016,.076,pixel)));`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(rough,.19,damp)+.073*fleck.g;
        roughnessFactor = mix(roughnessFactor,.93,coat);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        if (finish == ${ZINC}) metalnessFactor = .35*(1.-coat);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (finish == ${LAMP}) totalEmissiveRadiance += vec3(1.,.88,.65)*2.;
        // Warm diffuse return from the light paving on shaded street walls.
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.,.91,.79)
          * daylight * (.103-.081*abs(up)) * (1.-.55*wet);`);
  };
  material.customProgramCacheKey = () => 'miru-architecture-v2';
  return {
    material, weather,
    update({sky,climate}) {
      weather.set(climate?.wet ?? 0,climate?.snow ?? 0,1-(sky?.nightK ?? 0));
    },
    dispose() { material.dispose(); grain.dispose(); }
  };
}
