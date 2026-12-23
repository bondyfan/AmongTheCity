import * as T from 'three';
import { fieldGLSL } from '../indoor-light/core.js';
import { palette } from './palette.js';
import { silhouettes, stageSpots, spotGLSL, crowdGLSL, lights, halos } from './beams.js';

const halls=new WeakMap(),dressed=new WeakSet();

export const washGLSL=/* glsl */`
  ${spotGLSL}
  uniform vec3 lampTint[3];
  vec3 spotColour(vec3 p,vec3 n) {
    vec3 outLux=vec3(0.);
    for(int j=0;j<6;j++)outLux+=lampTint[j%3]*lampPower(j,p,n);
    return outLux;
  }
`;

export const mirrorGLSL=/* glsl */`
  ${crowdGLSL}
  vec3 stageMirror(vec3 p,vec3 eye,vec2 grain) {
    vec2 ray=-eye.xz/max(.13,eye.y);
    float cover=.81*crowdAt(p.xz+ray*.76)+.67*crowdAt(p.xz+ray*1.52);
    vec3 result=vec3(0.);
    for(int j=0;j<6;j++){
      vec2 d=p.xz+grain+ray*dxSource[j].y-dxSource[j].xz;
      result+=lampTint[j%3]*dxSource[j].w*streak(d,vec2(.54,1.88));
    }
    return result*(1.-min(.92,cover));
  }
`;

export function attachShow(root,mat,p,uniforms) {
  const size=Math.max(2*p.width,p.end);
  const mask=silhouettes(-size*.5,0,size);
  Object.assign(uniforms,stageSpots(root),{
    dxPeople:{value:mask.texture},dxZone:{value:mask.zone},
    lampTint:{value:palette(p).beams.map(v=>new T.Color(v))},
    hallOrigin:{value:root.position},hallAxes:{value:new T.Vector2(p.c,p.s)}
  });
  const state={mask,uniforms};
  halls.set(root,state);
  mat.addEventListener('dispose',()=>{
    mask.texture.dispose();
    if(halls.get(root)===state)halls.delete(root);
  });
}

// Work on the clone owned by this guest. The standard avatar and player
// materials are also used in the street and must never carry room uniforms.
function shadeGuest(a,uniforms) {
  const {mat,source}=a;
  if(!mat||mat===source||dressed.has(mat))return;
  dressed.add(mat);
  mat.customProgramCacheKey=()=> 'hall-guest-'+mat.type;
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.fragmentShader=fieldGLSL+washGLSL+`
      uniform vec3 hallOrigin,clubLeft,clubRight;
      uniform vec2 hallAxes,clubTime;
      uniform vec4 clubPlan;
      vec3 localVector(vec3 v) {
        return vec3(hallAxes.x*v.x-hallAxes.y*v.z,v.y,hallAxes.y*v.x+hallAxes.x*v.z);
      }
    `+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 toEye=localVector(vViewPosition*mat3(viewMatrix));
      vec3 p=localVector(cameraPosition-hallOrigin)-toEye;
      vec3 n=localVector(normal*mat3(viewMatrix));
      float side=.5+.4*sin(.85*clubTime.x+p.z*.59+p.x*.72);
      float lift=smoothstep(.03,1.42,p.y-clubPlan.w*step(p.z,0.));
      float edge=pow(1.-clamp(dot(n,normalize(toEye)),0.,1.),3.);
      float floorZone=smoothstep(clubPlan.y-.42,clubPlan.y+1.6,p.z);
      vec3 key=vec3(-p.x,2.85-p.y,clubPlan.z-p.z);
      float faces=max(0.,dot(n,key/max(.001,length(key))));
      float bar=indoorAt(p.xz).g;
      vec3 amber=vec3(1.,.51,.22);
      vec3 colour=mix(clubLeft,clubRight,side);
      vec3 light=vec3(.11,.077,.113)+vec3(.14,.125,.11)*max(n.y,0.);
      light+=amber*(.12+.88*bar+.42*(1.-floorZone))*(1.+.42*n.y);
      light+=floorZone*(colour*(.34+.42*faces+.11*clubTime.y)+vec3(.37,.26,.23)*faces);
      light+=spotColour(p,n)*1.78;
      vec3 rim=mix(amber*.36+clubRight*.31,colour+.19,floorZone);
      outgoingLight=(diffuseColor.rgb*light+rim*edge*(.083+.42*faces)+.027*max(0.,n.y)*light)*(.43+.57*lift);
      #ifdef TONE_MAPPING
        outgoingLight/=max(1.,toneMappingExposure);
      #endif
      #include <opaque_fragment>`);
  };
  mat.needsUpdate=true;
}

export function updateShow(root,q,guests,queue) {
  const state=halls.get(root);
  if(!state)return;
  const {mask,uniforms}=state;
  if(!q&&!guests&&!queue&&!state.busy)return;
  state.busy=!!(q||guests||queue);
  mask.clear();
  if(q)mask.add(q.u,q.v);
  for(const a of guests?.people??[]) {
    shadeGuest(a,uniforms);
    if(a.c.group.visible)mask.add(a.u,a.v);
  }
  for(const a of queue?.people??[])shadeGuest(a,uniforms);
  mask.texture.needsUpdate=true;
}

export function hallShow(root,p,H) {
  const beam=lights(root,p,H);
  const tint=new T.Color(palette(p).beams[0]);
  const lamp=new T.PointLight(0xffbf9a,4.6,5.8,1.65);
  lamp.visible=false;
  root.add(lamp);
  const glow=halos(root,4,{value:0});
  const sides=[-1,1];
  for(const [i,s] of sides.entries()) {
    glow(i,s*1.721,2.84,p.gate-.49,1.24,0xffad5c,.83);
    glow(i+2,s*1.04,p.drop+2.49,-1.03,1.17,p.drop?0xff569c:0xffae57,.88);
  }
  function show(t,pulse,q,guests,queue) {
    beam(t,pulse);
    lamp.visible=!!(q||queue);
    if(q&&q.v>p.gate) {
      // A single bounce from the audience side reaches the player's back
      // throughout the hall, including the first row at the dance prompt.
      lamp.position.set(q.u+1.12*Math.sin(t*.74),Math.min(H-.55,3.15),q.v-1.6);
      lamp.color.set(0xffc7b4).lerp(tint,.24);
    } else {
      lamp.position.set(0,q&&q.v>2.6?2.54:p.drop+2.42,q&&q.v>2.6?p.gate-2:-.92);
      lamp.color.set(0xffbf99);
    }
    lamp.intensity=(q&&q.v>p.gate?5.4:4.46)+1.64*pulse;
    updateShow(root,q,guests,queue);
  }
  show.hide=()=>{lamp.visible=false;updateShow(root);};
  return show;
}
