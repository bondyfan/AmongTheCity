import { grassBedUniforms as roots, ROOT_SPAN } from '../grass-bed.js';
import { PASTURE_SPAN } from './pasture.js';

// The dense verge and the wider tuft ring can be published on different
// frames. Keep the two centres, including the offset from a moving car.
export function packRoots(data,at,eye) {
  for (const {value:c} of [roots.uRootCentre,roots.uTuftCentre]) {
    data[at++]=c.z ? c.x-eye.x : 0;
    data[at++]=c.z ? c.y-eye.z : 0;
    data[at++]=c.z;
    data[at++]=0;
  }
}

// Place the original RG field in a spare paving slice at native resolution.
// The extra row and column on every edge keep bilinear filtering periodic.
export function uploadRoots(textures) {
  const field=roots.uRootDensity.value;
  if ((!roots.uRootCentre.value.z && !roots.uTuftCentre.value.z) ||
      textures.rootVersion===field.version) return;
  const {data,width:n}=field.image;
  const size=n+2;
  const rgba=textures.rootUpload ??= new Uint8Array(4*size*size);
  for(let z=0,k=0;z<size;z++) {
    const row=((z+n-1)%n)*n;
    for(let x=0;x<size;x++,k+=4) {
      const i=2*(row+(x+n-1)%n);
      rgba[k]=data[i];
      rgba[k+1]=data[i+1];
    }
  }
  textures.device.queue.writeTexture({texture:textures.terrain,origin:[0,0,textures.bedLayer-1]},
    rgba,{bytesPerRow:size*4},[size,size]);
  textures.rootVersion=field.version;
}

export const grassRoots=/* wgsl */ `
fn groundCover(w:vec2f,p:vec3f,d:f32) -> f32 {
  let near=frame.turf.z*(1.-smoothstep(27.,39.,length(p.xz-frame.turf.xy)));
  let farRoots=frame.tuft.z*(1.-smoothstep(134.,150.,length(p.xz-frame.tuft.xy)));
  if (near+farRoots<=0. || d>=148. || frame.weather.x>=.36) { return 0.; }
  let uv=(1.+fract(w/${ROOT_SPAN}.0)*${ROOT_SPAN/2}.0)/vec2f(textureDimensions(paving));
  let field=textureSampleLevel(paving,repeatSampler,uv,i32(textureNumLayers(paving))-3,0.).rg;
  let evidence=max(near*field.r,farRoots*field.g);
  return smoothstep(.015,.42,evidence)*(1.-smoothstep(103.,148.,d))
    *(1.-smoothstep(0.,.36,frame.weather.x))*(1.-smoothstep(18.,52.,abs(p.y)));
}
fn pastureAt(site:vec2f,d:f32) -> vec2f {
  if (d>=820. || frame.aerial.z>=140.) { return vec2f(0.); }
  let lot=textureSampleLevel(normals,repeatSampler,site/${PASTURE_SPAN}.,i32(textureNumLayers(normals))-3,0.).rg;
  return smoothstep(vec2f(.28),vec2f(.92),lot)*(1.-smoothstep(540.,820.,d))
    *(1.-smoothstep(55.,140.,frame.aerial.z));
}
fn fieldColour(c:vec3f,site:vec2f,roots:f32,meadow:f32,d:f32) -> vec3f {
  // Large patches remain legible after the final blade has faded.
  // Use world metres here. The wrapped 4800 m UV would reset the noise.
  let swath=noise(site*.049);
  let close=1.-smoothstep(70.,165.,d);
  let clump=noise(site*.34);
  let dry=saturate(.34+.99*(swath-.5)+.46*(clump-.5));
  let sod=mix(vec3f(.044,.094,.014),vec3f(.175,.18,.033),dry)
    *(.86+.34*clump+.15*close*(swath-.5));
  // Recover the base pigment under blue aerial shadows. Local shadow maps
  // still shade this turf along with the actual clumps growing on it.
  let dark=1.-smoothstep(.028,.12,dot(c,vec3f(.21,.72,.07)));
  let blue=smoothstep(.43,.9,c.b/max(.016,c.g));
  let pale=smoothstep(.115,.32,max(c.r,c.b));
  let strength=max(roots*(.46+.47*max(dark,blue)),meadow*(.68+.26*max(pale,blue)));
  return mix(c,sod,strength);
}
`;
