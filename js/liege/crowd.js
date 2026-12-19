import { mix32, pool, entry, sexOf } from '../characters/cast.js';

// Fictional casting weights, independent of the model library. The catalogue
// describes colour, age and clothing, not anyone's origin. Never apply this to
// a player's avatar, a uniform or a named role.
const palettes = {
  arab:  [0xc98e69,0xb57954,0x985e40,0xd59f7b],
  black: [0x623d2e,0x794b34,0x925c40,0x57362a],
  white: [0xe3aa87,0xd59f7b,0xc58a6a,0xe6b599],
};

export function liegePedestrian(seed,arch) {
  const slot=mix32(seed,0x41c3)%10;
  const group=slot<3?'arab':slot<6?'black':'white';
  const skin=palettes[group][mix32(seed,0x5287)%4];
  const age=/60|90/.test(arch)?'old':'adult';
  const candidates=pool(sexOf(arch),'adult',age);
  // Retain a range of outfits and ages even when a tone has only one model.
  const tone=group==='white'?0:group==='arab'?1:2;
  const matching=candidates.filter(id=>entry(id).tone===tone);
  const choices=matching.length && (tone===0 || mix32(seed,0x187)%3===0) ? matching : candidates;
  const avatar=choices[mix32(seed,0x4abc)%choices.length];
  return {group,skin,avatar};
}

// Reuse the actor's texture (including its streamed sharp version), rig,
// light patch and far animation uniforms. A small fixed set of swatches
// shares one program. Avoid tinting neutral eyes, hair and cloth.
const variants=new WeakMap();
export function crowdMaterial(material,source,target,far=false) {
  if(!target || !source || !material.map) return material;
  let cache=variants.get(material);
  if(!cache) variants.set(material,cache=new Map());
  if(cache.has(target)) return cache.get(target);
  const m=material.clone();
  Object.defineProperty(m,'map',{get:()=>material.map});
  const ratios=[16,8,0].map(shift=>{
    const k=((target>>shift)&255)/Math.max(1,(source>>shift)&255);
    return Math.max(.11,Math.min(1.45,k*k));
  });
  m.customProgramCacheKey=()=>material.customProgramCacheKey()+'-liege';
  m.onBeforeCompile=(sh,renderer)=>{
    material.onBeforeCompile(sh,renderer);
    sh.uniforms.uComplexion={value:ratios};
    sh.fragmentShader='uniform vec3 uComplexion;\n'+sh.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      vec3 rgbSkin = diffuseColor.rgb;
      float warmSkin = smoothstep(.012,.065,rgbSkin.r-rgbSkin.b)
        * smoothstep(.01,.08,rgbSkin.g) * (1.-smoothstep(2.6,4.,rgbSkin.r/max(.01,rgbSkin.g)));
      ${far?'':'warmSkin *= vFeature>1.5 ? 0. : (vFeature>.5 ? 1. : .78);'}
      diffuseColor.rgb *= mix(vec3(1.),uComplexion,warmSkin);`);
  };
  cache.set(target,m);
  return m;
}
