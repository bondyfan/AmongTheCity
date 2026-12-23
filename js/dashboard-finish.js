import * as THREE from 'three';
import { cabinMaterial } from './cabin-light.js';
import { U } from './carpaint.js';

// The fascia and rotating wheel each stay one draw. Soup carries the finish
// alongside the colour, so the switch glass needn't shine like the bezels.

// Only the wheel rim uses mapped UVs. Negative U selects the finish of
// otherwise untextured pieces without another vertex buffer.
export const WOOD=-1, BACKLIT=-2, CARBON=-3;
export function finish(hex,roughness=.55,metalness=0,pattern=0){
  return {c:new THREE.Color(hex).toArray(),r:roughness,m:metalness,pattern};
}

export const dashboardMaterial=new THREE.MeshStandardMaterial({
  vertexColors:true, envMapIntensity:.68, emissive:0x07080a,
});
dashboardMaterial.onBeforeCompile=sh=>{
  sh.uniforms.uCarNight=U.uCarNight;
  sh.vertexShader=sh.vertexShader
    .replace('#include <common>',`#include <common>
      attribute vec2 pbr;
      varying vec2 finish, rim;
      varying vec3 local;
    `)
    .replace('#include <begin_vertex>',`#include <begin_vertex>
      finish=pbr;
      local=position;
      rim=uv;
    `);
  sh.fragmentShader=sh.fragmentShader
    .replace('#include <common>',`#include <common>
      varying vec2 finish, rim;
      varying vec3 local;
      uniform float uCarNight;
      float fleck(vec3 v) {
        v=fract(v*.1031);
        v+=dot(v,v.zyx+31.7);
        return fract((v.x+v.z)*v.y)-.5;
      }
    `)
    .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      float grain=fleck(floor(local*648.));
      float detail=1.-smoothstep(.0012,.0038,length(fwidth(local)));
      roughnessFactor=finish.x;
      if(finish.x>.62) {
        // Padded grain in object space. The torus alone keeps its unwrapped
        // UVs, including on the flattened steering wheel.
        diffuseColor.rgb*=1.+grain*.38*detail;
        roughnessFactor+=grain*.15*detail;
        if(rim.y>0.) {
          vec2 punch=fract(rim*vec2(232.,24.))-.5;
          float perforation=1.-smoothstep(.12,.32,length(punch));
          diffuseColor.rgb*=1.-.56*detail*perforation;
          float seam=(rim.y-.345)*23.;
          float zig=abs(fract(rim.x*176.)-.5)*2.-.5;
          float thread=1.-smoothstep(.045,.21,abs(zig-seam));
          diffuseColor.rgb*=.57+.43*smoothstep(.04,.31,abs(seam));
          diffuseColor.rgb+=vec3(.11,.103,.089)*thread*detail;
        }
      } else if(abs(rim.x - float(${CARBON}))<.5) {
        vec2 weave=vec2(local.x+local.z,local.y-local.z)*1350.;
        float strand=sin(weave.x+weave.y)*sin(weave.x-weave.y);
        diffuseColor.rgb*=1.+strand*.38*detail;
        roughnessFactor+=.09*strand*detail;
      } else if(finish.y>.4) {
        diffuseColor.rgb*=1.+.2*detail*fleck(floor(local*vec3(19.,1600.,1600.)));
      } else if(abs(rim.x - float(${WOOD}))<.5) {
        float ring=local.y*810.+sin(local.x*20.)*2.;
        diffuseColor.rgb*=1.+.105*sin(ring)+.11*sin(ring*2.7)+grain*.13;
      }
    `)
    .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor=finish.y;')
    .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      if(abs(rim.x - float(${BACKLIT}))<.5) totalEmissiveRadiance+=diffuseColor.rgb*(.25+.55*uCarNight);
    `);
};
cabinMaterial(dashboardMaterial, true);
