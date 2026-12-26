import * as T from 'three';
import { jitter } from './brook.js';
import { localGLSL } from './breakers.js';

// A reusable, mip-filtered mat of tiny daughter fronds. Each family
// spreads from one of several offset lobes, with outliers at the edge.
export function* duckweedMaterial(water) {
  const size=256, pixels=new Uint8Array(size*size*4);
  // Keep the colour of the gaps green during mip filtering.
  new Uint32Array(pixels.buffer).fill(0x00318066);
  for (let i=0;i<1050;i++) {
    if (i%160===0) yield;
    const lobes=i%9,a=6.28*jitter(83,lobes),d=68*jitter(11,lobes);
    const theta=6.28*jitter(i,1),r=(23+39*jitter(7,lobes))*jitter(i,2)**.71;
    const px=128+d*Math.cos(a)+r*Math.sin(theta);
    const pz=128+.72*d*Math.sin(a)+r*Math.cos(theta);
    if (px<8 || pz<8 || px>247 || pz>247) continue;
    const light=.61+.46*jitter(i,5);
    for (let j=0;j<3;j++) {
      const u=theta+j*2.37, c=Math.cos(u),s=Math.sin(u);
      const radius=1+1.22*jitter(i,j+14);
      const cx=px+c*radius,cz=pz+s*radius;
      for (let z=Math.floor(cz)-3;z<=cz+3;z++) for (let x=Math.floor(cx)-3;x<=cx+3;x++) {
        const dy=z-cz,dx=x-cx,along=dx*c+dy*s,side=dx*s-dy*c;
        const t=Math.sqrt(along*along+side*side*1.72)/radius;
        if (t>1.18) continue;
        const at=4*(z*size+x),k=light*(1.08-.23*t+.065*along);
        pixels[at]=127*k; pixels[at+1]=171*k; pixels[at+2]=65*k;
        pixels[at+3]=Math.max(pixels[at+3],Math.min(255,(1.18-t)*600));
      }
    }
  }
  const map=new T.DataTexture(pixels,size,size);
  map.colorSpace=T.SRGBColorSpace;
  map.generateMipmaps=true;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  // No depth writes between overlapping islands. The small offset also
  // survives depth quantisation when viewed almost parallel to the water.
  // Skip low-coverage texels instead of partially overwriting the
  // negative reflection mask stored in the WebGPU water pass.
  const mat=new T.MeshLambertMaterial({map,transparent:true,alphaTest:.32,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
  mat.onBeforeCompile=shader=>{
    const {uWake,uWakeBox,uWind,uTime}=water.uniforms;
    Object.assign(shader.uniforms,{uWake,uWakeBox,uWind,uTime});
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
      ${localGLSL}
      uniform float uWind,uTime;
    `).replace('#include <begin_vertex>',`#include <begin_vertex>
      vec2 p=(instanceMatrix*vec4(position,1.)).xz;
      if(uWakeBox.w>0.){
        vec2 rel=p-uWakeBox.xy;
        float detail=1.-smoothstep(8.5,11.8,length(rel));
        if(detail>0.) {
          float wave=(texture2D(uWake,wakeUV(rel)).a*255.-128.)/512.;
          transformed.y+=uWakeBox.w*detail*(wave+dot(sin(windPhase(p-originXZ(),uTime)),vec2(.029,.018))*uWind);
        }
      }
    `);
  };
  return mat;
}
