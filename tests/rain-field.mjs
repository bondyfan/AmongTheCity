// From a local Vite game, run
// await (await import('/tests/rain-field.mjs')).checkRainField(__atc.renderer)
// Compare the shader's full-resolution waterline and tyre threshold along
// Palackého třída. Filtering in the GPU and 8-bit readback round at the edge.
import * as T from 'three';
import { weatherGround } from '../js/weather-material.js';
import { NOISE_GLSL } from '../js/groundglsl.js';
import { PUDDLES, filmDepth, basin } from '../js/puddles.js';

export function checkRainField(renderer) {
  const shader = {
    uniforms: {},
    vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: NOISE_GLSL + PUDDLES + `
      void main() {
        vec2 p = vec2(34.,-173.) + gl_FragCoord.xy*.02;
        float k = standingWater(p, textureLod(uBanks,p/24.,0.).r,
          textureLod(uBanks,p.yx/8.,0.).r, 0., 1.);
        gl_FragColor = vec4(k,0.,0.,1.);
      }`,
  };
  weatherGround(shader);
  const mesh = new T.Mesh(new T.PlaneGeometry(2,2), new T.ShaderMaterial(shader));
  const target = new T.WebGLRenderTarget(1024,256);
  const cam = new T.OrthographicCamera(-1,1,1,-1,.1,10);
  cam.position.z = 2;
  const pixels = target.width * target.height;
  const prev = renderer.getRenderTarget(), buf = new Uint8Array(pixels*4);
  try {
    renderer.setRenderTarget(target);
    renderer.render(mesh,cam);
    renderer.readRenderTargetPixels(target,0,0,target.width,target.height,buf);
  } finally {
    renderer.setRenderTarget(prev);
    mesh.geometry.dispose();
    mesh.material.dispose();
    target.dispose();
  }
  let differences = 0, water = 0;
  const road = { id: 6, v: 0, up: 1, across: .5 };
  for (let i=0; i<pixels; i++) {
    const k = buf[4*i]/255;
    const x = 34 + (i%target.width + .5)*.02;
    const z = -173 + (Math.floor(i/target.width) + .5)*.02;
    const tyre = filmDepth(basin(x,z,1), road, 1, 0) > .32;
    const visible = k * (.54 + .46*k) > .32;
    if (visible) water++;
    if (tyre !== visible) differences++;
  }
  if (!water || differences > pixels*.01) throw Error(JSON.stringify({pixels,water,differences}));
  return {pixels,water,differences};
}
