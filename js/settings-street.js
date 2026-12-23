import { BufferAttribute } from 'three';

// Street surfaces share a draw with the carriageway. Mark just the furniture
// at the tail of that buffer. One byte per vertex keeps roads and kerbs solid
// without a second draw, a new material per cell or a rebuilt worker recipe.
function fadeMaterial(mat, range, factor, marked) {
  const prior = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.customProgramCacheKey = () => key + '-street-distance-' + factor;
  mat.onBeforeCompile = function (shader, renderer) {
    prior.call(this, shader, renderer);
    if (marked) this.defaultAttributeValues = { ...this.defaultAttributeValues, atcFurniture: [0] };
    shader.uniforms.uFurnitureRange = range;
    shader.vertexShader = `
      uniform float uFurnitureRange;
      varying float vFurnitureFade;
      ${marked ? 'attribute float atcFurniture;' : ''}
    ` + shader.vertexShader.replace('#include <project_vertex>', `
      #include <project_vertex>
      vFurnitureFade = 0.;
      ${marked ? 'if (atcFurniture > .5)' : ''} {
        vec4 streetPoint = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          streetPoint = instanceMatrix * streetPoint;
        #endif
        float r = uFurnitureRange * ${factor.toFixed(2)};
        float d = distance((modelMatrix * streetPoint).xz, cameraPosition.xz);
        vFurnitureFade = smoothstep(r - min(72., r * .19), r, d);
      }
    `);
    // Stable coverage in screen space, independent of MSAA and render order.
    shader.fragmentShader = 'varying float vFurnitureFade;\n' +
      shader.fragmentShader.replace('#include <clipping_planes_fragment>', `
        #include <clipping_planes_fragment>
        if (vFurnitureFade > 0. && vFurnitureFade >=
            fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))))) discard;
      `);
  };
}

export function installStreetFade(world) {
  const range = { value: 385 };
  const { flat, streetDeco, terrace, lampPost } = world.mats;
  fadeMaterial(flat, range, 1, true);
  fadeMaterial(streetDeco, range, 1, false);
  fadeMaterial(terrace, range, .74, false);
  // Motorway masts share this material but have no marker.
  fadeMaterial(lampPost, range, 1.45, true);
  world.streetFade = {
    range,
    mark(mesh) {
      const start = mesh.userData.streetEnd ?? (mesh.name.endsWith('Posts') ? 0 : null);
      const geo = mesh.geometry;
      if (start == null || start >= geo.attributes.position.count) return;
      const marker = new Uint8Array(geo.attributes.position.count);
      marker.fill(1, start);
      geo.setAttribute('atcFurniture', new BufferAttribute(marker, 1));
    },
  };
}
