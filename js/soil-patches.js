import { soilWetness } from './offroad-contact.js';

export const soilUniform = { get value() { return soilWetness(); } };

// Match mudAt in absolute metres. Use wrapped coordinates only for the
// broken, sub-metre edge. A saturated parcel still has islands of turf.
function patches(gpu) {
  const f=gpu ? 'let' : 'float', noise=gpu ? 'noise' : 'atcNoise';
  const rgb=gpu ? 'vec3f' : 'vec3', rgba=gpu ? 'vec4f' : 'vec4';
  return `
  ${gpu ? 'fn soilPatch(p:vec2f,uv:vec2f,d:f32,shade:f32,wet:f32,snow:f32)->vec4f'
    : 'uniform float uSoilWet; vec4 soilPatch(vec2 p,vec2 uv,float d,float shade,float wet,float snow)'} {
    if (d>=43. || snow>=.05) { return ${rgba}(0.); }
    ${f} damp=.47+.21*sin(.164*p.x+.093*p.y)+.17*sin(.237*p.y-.058*p.x)
       +.11*sin(.41*p.x-.36*p.y)+.075*sin(1.37*p.x+1.91*p.y);
    ${f} mud=smoothstep(.74,1.07,damp+shade+.42*wet)*(1.-smoothstep(0.,.05,snow));
    if (mud<.19) { return ${rgba}(0.); }
    ${f} clay=${noise}(uv*1.25);
    ${f} grain=${noise}(uv*8.);
    ${f} broken=.64*clay+.36*grain;
    ${f} amount=smoothstep(.19,.93,mud)*smoothstep(.38,.72,broken+.19*(mud-.74));
    ${f} strength=.87*amount*(1.-smoothstep(24.,43.,d));
    ${f} tint=.46+.64*grain+.36*clay;
    return ${rgba}(${rgb}(.095,.052,.026)*tint,strength);
  }`;
}

export const patchesGL=patches(false);
export const patchesGPU=patches(true);
