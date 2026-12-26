// One set of analytic light sources for the visited flat. No per-house GPU
// textures or new lights. Positions stay in metres, relative to the door.
import * as THREE from 'three';
import { climate } from './climate.js';

const vec = () => ({ value: new THREE.Vector4() });
const U = {
  flatOrigin:vec(), flatAxes:vec(), flatSize:vec(), flatSun:vec(), flatLamp:vec(),
  flatPanes:{value:Array.from({length:6},()=>new THREE.Vector4())},
  flatHall:vec(), flatLimits:vec()
};
export { U as flatLight };
const lit = new WeakSet();
const pars = /* glsl */`
uniform vec4 flatOrigin,flatAxes,flatSize,flatSun,flatLamp,flatPanes[6],flatHall,flatLimits;

void shadeFlat(inout vec3 light, vec3 base, vec3 n, vec3 pos) {
  if(flatOrigin.w<.5)return;
  vec3 rel=pos-flatOrigin.xyz;
  if(rel.y<-.025||rel.y>flatSize.z+.025)return;
  vec2 p=vec2(dot(rel.xz,flatAxes.xy),dot(rel.xz,flatAxes.zw));
  vec3 N=vec3(dot(n.xz,flatAxes.xy),n.y,dot(n.xz,flatAxes.zw));
  float hall=1.-smoothstep(flatLimits.y-.045,flatLimits.y+.035,abs(p.y-flatLimits.x));
  if(hall>0. && abs(p.x)<flatLimits.z){
    float d=min(min(abs(p.x-flatHall.x),abs(p.x-flatHall.y)),min(abs(p.x-flatHall.z),abs(p.x-flatHall.w)));
    float pool=exp2(-d*d*.73)*smoothstep(.0,flatSize.z,rel.y);
    light=mix(light,light*(.60+.30*pool)+base*vec3(.17,.142,.104)*pool*flatSun.w,hall);
  }
  if(flatSize.x<=0.||abs(p.x)>flatSize.x+.055||p.y<-.04||p.y>flatSize.y+.14)return;
  float edge=min(flatSize.x-abs(p.x),min(p.y,flatSize.y-p.y+.10));
  float inside=smoothstep(-.04,.045,edge);
  float depth=flatSize.y-p.y;
  float sky=0.;
  float split=flatSize.w;
  for(int i=0;i<6;i++){
    vec4 pane=flatPanes[i];
    if(pane.w<=0.)continue;
    vec3 ray=vec3(pane.x-p.x,pane.y-rel.y,depth+.13);
    float r2=dot(ray,ray);
    float visible=mix(.11,1.,smoothstep(-.08,.12,(p.x-split)*(pane.x-split)));
    float incidence=max(dot(N,ray)*inversesqrt(max(.02,r2)),0.);
    float spread=1./(1.+r2/(.58+pane.w*.58));
    float cone=1.-smoothstep(pane.z,pane.z+1.15+max(0.,depth),abs(ray.x));
    sky+=visible*(.22+.78*incidence)*spread*(.16+.84*cone)*min(1.35,pane.w*.52);
  }
  float k=1.-exp2(-sky*2.7);
  float ceiling=1.-smoothstep(0.,.44,flatSize.z-rel.y);
  float lower=1.-smoothstep(.0,.28,rel.y);
  float seam=(1.-smoothstep(.0,.27,edge))*(ceiling+lower);
  vec3 L=vec3(flatLamp.x-p.x,flatSize.z-.21-rel.y,flatLamp.y-p.y);
  float lamp=flatLamp.z*(.25+.75*max(dot(normalize(L),N),0.))/(1.+.53*dot(L,L));
  float sun=flatSun.x;
  vec3 tint=mix(vec3(.79,.94,1.14),vec3(1.25,.78,.45),flatSun.y);
  // Retain surface albedo, direct point lights and a readable bounce floor.
  vec3 fill=light*mix(.52,.79,k);
  fill+=base*(tint*sun*(1.46*k+.034)+vec3(1.,.62,.33)*lamp*.64*flatSun.w);
  light=mix(light,fill*(1.-.31*seam),inside);
}
`;

// Preserve the existing facade, person and lamp shader hooks and cache keys.
export function localLight(mat) {
  if(!mat || lit.has(mat) || !(mat.isMeshLambertMaterial||mat.isMeshStandardMaterial) || mat.transparent)return;
  lit.add(mat);
  const old=mat.onBeforeCompile, key=mat.customProgramCacheKey();
  mat.customProgramCacheKey=()=>key+'-room-field-v1';
  mat.onBeforeCompile=function(sh,renderer) {
    old.call(this,sh,renderer);
    // A cached facade material may already carry this hook through a copy.
    // Install the declarations and the call only once per shader source.
    if (sh.fragmentShader.includes('void shadeFlat(')) return;
    Object.assign(sh.uniforms,U);
    sh.fragmentShader=sh.fragmentShader.replace('void main() {',pars+'\nvoid main() {')
      .replace('#include <opaque_fragment>',`
        shadeFlat(outgoingLight,diffuseColor.rgb,inverseTransformDirection(normal,viewMatrix),
          cameraPosition - (vec4(vViewPosition,0.) * viewMatrix).xyz);
        #include <opaque_fragment>`);
  };
  mat.needsUpdate=true;
}

export function updateRoom(visit, sky) {
  const h=visit?.house;
  U.flatOrigin.value.w=0;
  if(!h?.detail || h.inTransit || h.ride || h.m.damaged)return;
  const {p,floor,flat}=h, {fr}=p;
  localLight(h.m._shell?.material);
  localLight(h.m._solid?.material);
  const u=flat?.door.u ?? 0, v=flat?.door.v ?? p.block.middle, sign=flat?.side ?? 1;
  U.flatOrigin.value.set(fr.cx+fr.ux*u+fr.vx*v,floor.y,fr.cz+fr.uz*u+fr.vz*v,1);
  U.flatAxes.value.set(fr.ux,fr.uz,fr.vx*sign,fr.vz*sign);
  const daylight=1-sky.nightK;
  U.flatSun.value.set(daylight*(1-.46*climate.cloud),sky.warm,0,1/Math.max(1,sky.exposure));
  U.flatSize.value.set((flat?.span ?? 0)*.5,flat?.depth ?? 0,floor.h,(flat?.split ?? 1e4)-u);
  const lamp=U.flatLamp.value.set(0,0,0,0);
  const hall=U.flatHall.value.set(1e4,1e4,1e4,1e4);
  const mid=p.block.middle;
  let dist=Infinity;
  const eye=(visit.pos.x-fr.cx)*fr.ux+(visit.pos.z-fr.cz)*fr.uz;
  for (const lens of h.lights) {
    const l=lens.target.d;
    if(l.cab)continue;
    if(!l.room && Math.abs(l.v-mid)<.18) {
      let x=l.u-u;
      for(let j=0;j<4;j++) {
        const y=hall.getComponent(j);
        if(Math.abs(x+u-eye)<Math.abs(y+u-eye)){hall.setComponent(j,x);x=y;}
      }
    }
    if(!flat|| !l.room || l.u<flat.u0 || l.u>flat.u1 || l.v<flat.v0 || l.v>flat.v1)continue;
    const d=Math.abs(l.u-u);
    if(d<dist){dist=d;lamp.set(l.u-u,(l.v-v)*sign,1,0);}
  }
  U.flatLimits.value.set((mid-v)*sign,Math.abs(mid-p.block.hall),fr.hu+Math.abs(u),0);
  for(let i=0;i<6;i++){
    const pane=flat?.windows[i], o=U.flatPanes.value[i];
    if(!pane){o.w=0;continue;}
    const {left,right,base,top,reach}=pane;
    o.set((left+right)*.5,(base+top)*.5,(right-left)*.5,(right-left)*(top-base)/(1+reach*.7));
  }
}
