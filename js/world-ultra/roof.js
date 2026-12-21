// Follow the courses in roofatlas.js, including the sheet count of metal
// and copper trays. Sample the original atlas once. No new roof or caster.
const relief = /* glsl */ `
  float detail = (1.-smoothstep(27.,58.,length(vViewPosition)))*(1.-snowRoof);
  if (detail>.001 && ri!=7 && ri!=9) {
    vec2 pitch = vec2(ri==1 ? 10. : 12., ri==0 ? 8. : 10.);
    vec2 q = t*pitch;
    vec2 pixel = fwidth(q);
    vec3 chips = texture2D(uRoofGrain,vec2(ra,rb)*.197).rgb-.5;
    float rain = texture2D(uRoofGrain,vec2(ra*.042,rb*.003)).r;
    vec2 tilt = chips.xy*.065;
    if (ri==0 || ri==1 || ri==5) {
      vec2 k = 1.-smoothstep(vec2(.13),vec2(.65),pixel);
      tilt.x += (ri==0 ? .22 : .041)*sin(6.283185*q.x)*k.x;
      tilt.y += (.27*smoothstep(.86,1.,fract(q.y))-.05)*k.y;
    } else if (ri==4 || ri==6) {
      float rib = fract(t.x*8.+.5)-.5;
      tilt.x += .44*sign(rib)*(1.-smoothstep(.01,.064,abs(rib)))*(1.-smoothstep(.19,.62,pixel.x));
    } else if (ri==3) {
      tilt += chips.yz*.31;
    }
    vec3 axis = vec3(hd.x,0.,hd.y);
    roofSlope = (axis*tilt.x + cross(axis,rn)*tilt.y)*detail;
    tx.rgb *= 1. + detail*(chips.x*.23-(.042+.12*uRoofAir.x)*rain);
  }`;

// All pitched models with the same atlas share the material, including
// their original night, snow and household uniforms.
export function roofFinish(roof,bank,grain,air) {
  const original=roof?.material;
  if (!original?.map || !roof.geometry.attributes.uv) return;
  let entry=bank.get(original);
  if (!entry) {
    const mat=original.clone();
    mat.name='world-ultra:roof';
    mat.customProgramCacheKey=()=>original.customProgramCacheKey()+'-roof-ultra';
    mat.onBeforeCompile=(sh,renderer)=>{
      original.onBeforeCompile.call(mat,sh,renderer);
      sh.uniforms.uRoofGrain={value:grain};
      sh.uniforms.uRoofAir={value:air};
      sh.fragmentShader='uniform sampler2D uRoofGrain; uniform vec3 uRoofAir;\n'+sh.fragmentShader
        .replace('void main() {','void main() { vec3 roofSlope=vec3(0.);')
        .replace(/tx = textureGrad\(uRoof,[^;]+;/, match=>match+relief)
        .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
          normal=normalize(normal+mat3(viewMatrix)*roofSlope);`);
    };
    entry={mat,refs:0};
    bank.set(original,entry);
  }
  entry.refs++;
  roof.material=entry.mat;
  return ()=>{
    if (roof.material===entry.mat) roof.material=original;
    if (!--entry.refs) {
      bank.delete(original);
      entry.mat.dispose();
    }
  };
}
