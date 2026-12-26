// LKPD. Reuse the road worker's panel boundaries and grade, down to the
// kink in 09/27. Only modulate the existing lit asphalt, under the paint.
import * as THREE from 'three';
import { runwayInto } from './runway.js';
import { SURF } from './surfaces.js';
import { CHUNK } from './config.js';
import { rnd } from './treeshapes.js';

function aggregate() {
  const size = 256, data = new Uint8Array(size*size);
  for (let i=0; i<data.length; ++i) data[i] = rnd(i,176)*256;
  const map = new THREE.DataTexture(data,size,size,THREE.RedFormat);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 8;
  map.needsUpdate = true;
  return map;
}

export function runwaySurface(road, terrain) {
  const positions = [], uv = [], indices = [];
  let deck = false;
  const sink = {
    mark() {}, fixFrom() {}, at(kind) { deck = kind === SURF.asphalt; },
    ln:new Float32Array(12),
    quad(...p) {
      if (!deck) return;
      const i = positions.length/3;
      const distance = Math.hypot(p[3]-p[0],p[5]-p[2]);
      const {dx,dz} = road._runway;
      const along = (p[0]-road.p[0][0])*dx + (p[2]-road.p[0][1])*dz;
      const half = road.w/2;
      positions.push(...p.slice(0,12));
      uv.push(along,half,along+distance,half,along+distance,-half,along,-half);
      indices.push(i,i+1,i+2,i,i+2,i+3);
    },
  };
  const xs=road.p.map(p=>Math.floor(p[0]/CHUNK)), zs=road.p.map(p=>Math.floor(p[1]/CHUNK));
  for (let i=Math.min(...xs); i<=Math.max(...xs); ++i) {
    for (let j=Math.min(...zs); j<=Math.max(...zs); ++j) runwayInto(sink,road,i,j,terrain);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  const map = aggregate();
  const mat = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, blending:THREE.MultiplyBlending,
    polygonOffset:true, polygonOffsetFactor:-.01, polygonOffsetUnits:-1,
    uniforms:{ aggregate:{value:map}, strength:{value:1} },
    vertexShader:`
      varying vec2 metres;
      varying vec3 delta;
      void main() {
        metres=uv;
        delta=position-cameraPosition;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position+vec3(0.,.008,0.),1.);
      }
    `,
    fragmentShader:`
      uniform sampler2D aggregate;
      uniform float strength;
      varying vec2 metres;
      varying vec3 delta;
      float grain(vec2 p){return texture2D(aggregate,p/256.).r-.5;}
      void main() {
        vec2 p=metres;
        float range=length(delta);
        float a=strength*(1.-smoothstep(100.,235.,range));
        if(a<.002) discard;
        float fleck=grain(p*24.);
        float rough=grain(p*4.3);
        float swath=grain(p*vec2(.17,1.3));
        float grit=grain(p*vec2(.32,8.5));
        float wear=grain(p*vec2(.037,.35));
        float e=abs(p.y);
        float side=p.y+.025*rough+.012*fleck;
        float row=floor(side/4.7);
        float bay=floor((p.x+.12*swath)/39.+row*.287);
        float mixAge=grain(vec2(bay,row)+.5);
        float seam=abs(fract(side/4.7+.5)-.5)*4.7;
        float join=1.-smoothstep(.012,.06+fwidth(p.y),seam);
        float aggregateK=.97+.42*fleck+.27*rough+.39*grit+.24*mixAge+.29*swath+.13*wear;
        float offset=abs(e-4.45+.22*wear);
        float tyre=grain(p*vec2(.052,4.7));
        float tread=grain(p*vec2(.11,12.));
        float pair=1.-smoothstep(.07,.22+fwidth(p.y),abs(offset-.46));
        float track=(1.-smoothstep(.65,5.6,offset))*(.25+.36*tyre+.31*tread+.22*pair);
        track+=(1.-smoothstep(0.,2.8,e))*(.12+.18*tyre);
        float tar=clamp(aggregateK-.28*join-track,.37,1.52);
        vec3 hue=mix(vec3(1.,.993,.99),vec3(1.13,1.02,.92),clamp(.65+wear+mixAge,0.,1.));
        gl_FragColor=vec4(mix(vec3(1.),tar*hue,a),1.);
      }
    `,
  });
  mat.userData.flightSurface='runway';
  mat.addEventListener('dispose',()=>map.dispose());
  const mesh = new THREE.Mesh(geo,mat);
  mesh.name='LKPD • weathered runway';
  mesh.renderOrder=-2;
  return mesh;
}
