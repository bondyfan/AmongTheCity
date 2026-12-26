import * as T from 'three';
import { smooth } from './ground-contact.js';
import { SURF } from './surfaces.js';
import { trackedLayer } from './forest-track.js';
import { wheelBand } from './forest-track-weather.js';
import { weatherField } from './weather-material.js';

// Estimate the movable fraction at this tyre, including the worn band of
// an unsealed lane. A road centreline alone misses grass and paved edges.
export function looseSoil(p, fallback = 0) {
  if (p.id == null) return fallback;
  if (p.id > SURF.gravel) return 0;
  if (p.id >= SURF.dirt && trackedLayer(p.v)) {
    const kind = Math.floor((-p.v - .02) * 25);
    if (kind >= 4) return 0;
    const bank = weatherField(p.x/24,p.z/24), fine = weatherField(p.z/8,p.x/8);
    const g = .72*weatherField(p.x/24,p.z/24,1) + .28*weatherField(p.z/8,p.x/8,1);
    const rut = wheelBand(p.u,p.v,bank,fine,g);
    return (kind === 3 ? .44 : kind === 1 ? .7 : 1) * (.55 + .45*rut);
  }
  if (p.id === SURF.gravel) return .38;
  if (p.id === SURF.dirt || p.id === SURF.farm) return 1;
  return p.id === SURF.forest ? .78 : .57;
}

// Darken the actual lit surface. With premultiplied RGB this gives
// ground * (1 - coverage + coverage * tint), preserving grit and shade.
export const rubber = [.078,.072,.089];
export const earth = [.29,.19,.105];
export const imprintBlend = {
  premultipliedAlpha:true, blending:T.CustomBlending, blendSrc:T.DstColorFactor,
  blendDst:T.OneMinusSrcAlphaFactor, blendSrcAlpha:T.OneFactor, blendDstAlpha:T.OneMinusSrcAlphaFactor,
};

// Alpha atlas, left half rubber, right half disturbed soil. Each tyre has
// continuous metre coordinates. Mip filtering softens the fine grooves.
export function imprintMap() {
  const size=128, height=512;
  const pixels=new Uint8Array(2*size*height*4).fill(255);
  let seed=3819;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for (let j=0; j<height; j++) {
    const t=2*Math.PI*j/height;
    const smear=.061*Math.sin(13*t)+.036*Math.sin(41*t);
    const patch=.72+.18*Math.sin(t*7)+.09*Math.sin(t*17);
    for (let i=0; i<size; i++) {
      const x=2*(i+.5)/size-1, d=Math.abs(x);
      const k=(j*size*2+i)*4+3;
      pixels[k]=255*(1-smooth(.44,1,d));
      const grit=random();
      const cut=Math.abs(x+smear+.045*(grit-.5));
      const edge=.77+.069*Math.sin(t*23+4*x)+.06*Math.sin(t*37-3*x)+.12*(grit-.5);
      const core=1-smooth(edge-.19,edge+.12,cut);
      const rib=Math.abs(cut-.31);
      const groove=(1-smooth(.023,.055,rib))*.26;
      const block=Math.sin(t*48-6*cut+smear*8);
      const churn=.51+.49*grit+.18*block-groove;
      const clod=smooth(.74,.97,grit)*(1-smooth(.71,1,d))*.76;
      pixels[k+size*4]=255*Math.min(1,Math.max(clod,core*churn*patch*1.35));
    }
  }
  const map=new T.DataTexture(pixels,2*size,height);
  map.wrapT=T.RepeatWrapping;
  map.generateMipmaps=true;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  return map;
}
