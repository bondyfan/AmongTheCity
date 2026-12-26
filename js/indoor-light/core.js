import * as T from 'three';
import { indoorProfile } from './profiles.js';

// All electric lighting compensates for the same outdoor camera response.
export const EXPOSURE_DAY=.86, EXPOSURE_NIGHT=2.5;
export const indoorNight={value:0};
export const dimmer=k=>Math.pow(EXPOSURE_DAY/EXPOSURE_NIGHT,k);

export const indoorGLSL=/* glsl */`
  float indoorDim(float night) { return exp2(${Math.log2(EXPOSURE_DAY/EXPOSURE_NIGHT).toFixed(7)}*night); }
  float indoorHash(vec2 p) {
    vec3 a=fract(p.xyx*vec3(.1031,.103,.0973));
    a+=dot(a,a.yzx+33.33);
    return fract((a.x+a.y)*a.z);
  }
  float indoorGrain(vec2 p) {
    vec2 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(indoorHash(i),indoorHash(i+vec2(1,0)),f.x),
               mix(indoorHash(i+vec2(0,1)),indoorHash(i+1.),f.x),f.y);
  }
  vec2 indoorReflection(vec2 point,vec2 direction,float slope,float height) {
    return point+direction*(height/max(.035,slope));
  }
  vec3 indoorBounce(vec3 tint,vec4 field,float day) {
    return vec3(.31,.28,.26)+day*(.14+.24*field.b)+tint*field.g*.81;
  }
  float indoorContact(vec4 field) {
    return (1.-.84*field.r)*(1.-.91*field.a);
  }
`;

export const fieldGLSL=/* glsl */`
  uniform sampler2D indoorAtlas;
  uniform vec4 indoorBounds;
  vec4 indoorAt(vec2 p) {
    vec2 uv=(p-indoorBounds.xy)*indoorBounds.zw;
    vec2 edge=min(uv,1.-uv);
    return texture2D(indoorAtlas,uv)*step(0.,min(edge.x,edge.y));
  }
`;

export function lightTexture(data,width,height) {
  const tex=new T.DataTexture(data,width,height);
  tex.minFilter=tex.magFilter=T.LinearFilter;
  tex.needsUpdate=true;
  return tex;
}

// THREE.Material.clone omits the shader hooks on the source. Keep its
// vertex attributes, textures and cache key when a room owns the uniforms.
export function roomMaterial(source) {
  const mat=source.clone();
  mat.customProgramCacheKey=()=>source.customProgramCacheKey();
  mat.onBeforeCompile=source.onBeforeCompile;
  return mat;
}

// One attachment per architecture batch. Preserve any previous material
// customization and keep the program key independent of the address.
export function indoorMaterial(material,profile,uniforms,apply) {
  indoorProfile(material,profile,uniforms);
  const before=material.onBeforeCompile,key=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>key+'-indoor-'+profile;
  material.onBeforeCompile=function(shader,renderer) {
    before.call(this,shader,renderer);
    Object.assign(shader.uniforms,uniforms);
    apply(shader);
    shader.fragmentShader=indoorGLSL+shader.fragmentShader;
  };
  material.needsUpdate=true;
  return material;
}

export function bindField(field) {
  const {data,width,height,bounds}=field;
  const atlas=lightTexture(data,width,height);
  return {indoorAtlas:{value:atlas},indoorBounds:{value:new T.Vector4(...bounds)}};
}
