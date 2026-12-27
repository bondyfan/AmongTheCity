import * as T from 'three';

// Four samples per metre. The repeat period divides the floating origin
// used by WebGPU. Only the inner 48 m are visible, including after a survey.
const size=480, scale=size/120;
function deposit(data,x,z,radius,red,green=0,blue=0,alpha=0) {
  const u=x*scale-.5,v=z*scale-.5,r=radius*scale,inv=1/(r*r);
  for (let j=Math.ceil(v-r);j<=v+r;j++) {
    const row=((j%size+size)%size)*size, dz=(j-v)**2*inv;
    for (let i=Math.ceil(u-r);i<=u+r;i++) {
      const f=1-dz-(i-u)**2*inv;
      if (f<=0) continue;
      const p=4*(row+(i%size+size)%size),w=f*f;
      // Gradually approach full coverage. A hard clamp draws a visible
      // contour around dense patches when viewed across the pond.
      data[p]+=Math.round(red*w*(1-data[p]/255));
      if (!green) continue;
      data[p+1]=Math.min(255,data[p+1]+Math.round(green*w));
      data[p+2]=Math.min(255,data[p+2]+Math.round(blue*w));
      data[p+3]=Math.min(255,data[p+3]+Math.round(alpha*w));
    }
  }
}

// R stores the extent of sheltered, organic shallows. GBA store projected
// leaf area at the root, middle and top, so a short tuft cannot shade a head.
export class WetlandLight {
  constructor() {
    this.next=new Uint8Array(size*size*4);
    const map=this.map=new T.DataTexture(new Uint8Array(this.next.length),size,size);
    map.name='Wetland cover';
    map.wrapS=map.wrapT=T.RepeatWrapping;
    map.minFilter=map.magFilter=T.LinearFilter;
  }

  *survey(lists,growth) {
    this.next.fill(0);
    let count=0;
    for (const [kind,list] of lists) for (const a of list) {
      if (++count%12===0) yield;
      const floating=kind==='duckweed'||kind==='pad',tall=kind==='cattail'||kind==='reed';
      deposit(this.next,a.x,a.z,floating?8.6:tall?7.4:4.8,floating?40:tall?18:11);
      if (floating) continue;
      const h=a.h*growth*(tall?1.88:kind==='sedge'?.67:.48);
      const width=.77+.23*a.tone;
      deposit(this.next,a.x,a.z,width,0,kind==='straw'?48:136,
        117*T.MathUtils.smoothstep(h,.46,1.22),87*T.MathUtils.smoothstep(h,1.18,2.1));
    }
  }

  commit() {
    const image=this.map.image;
    [image.data,this.next]=[this.next,image.data];
    this.map.needsUpdate=true;
  }
}

// Probe the canopy towards the sun. At noon this mostly samples overhead
// leaves, while at low angles adjacent stands become much more important.
export const wetlandWGSL=/* wgsl */`
fn reedCover(pos:vec3f) -> f32 {
  let profile=textureSampleLevel(emission,repeatSampler,pos.xz/120.,0.).gba;
  let lower=mix(profile.x,profile.y,smoothstep(.08,.84,pos.y));
  return mix(lower,profile.z,smoothstep(.76,1.48,pos.y))*(1.-smoothstep(1.38,1.98,pos.y));
}
fn reedLight(pos:vec3f) -> vec2f {
  let shade=reedCover(pos);
  let near=reedCover(pos+.41*frame.sun.xyz);
  let far=reedCover(pos+1.04*frame.sun.xyz);
  // Neighbours block direct rays more than diffuse sky and water bounce.
  return vec2f(1.-.42*shade,(1.-.59*near)*(1.-.44*far)*(1.-.15*shade));
}
// RGB is diffuse response. W is the untinted glint from wax or seed hairs.
fn reedSun(n:vec3f,view:vec3f,edge:f32,head:bool) -> vec4f {
  let nv=dot(n,view);
  let nl=dot(n,frame.sun.xyz);
  let grazing=1.-abs(nv);
  if (head) {
    let rim=grazing*grazing*smoothstep(-.46,.63,nl);
    return vec4f(vec3f(max(0.,.17+.83*nl))+rim*vec3f(1.,.73,.41),rim*.032);
  }
  let incidence=nl*sign(nv);
  let forward=max(0.,-dot(view,frame.sun.xyz));
  let through=.105+max(-incidence,0.)*(.54+.43*forward)+edge*(.47+.37*forward);
  let wax=max(0.,2.*nv*nl-dot(view,frame.sun.xyz));
  let shine=pow(wax,12.)*(.055+.16*grazing)+edge*.035;
  return vec4f(vec3f(max(0.,incidence))+vec3f(1.19,1.,.54)*through,shine);
}
`;

export const wetlandGLSL=/* glsl */`
  uniform sampler2D uWetland;
  uniform vec3 uMarshSun;
  varying vec2 vReedLight;
  float reedCover(vec3 pos) {
    vec3 profile=texture2D(uWetland,pos.xz/120.).gba;
    float lower=mix(profile.x,profile.y,smoothstep(.08,.84,pos.y));
    return mix(lower,profile.z,smoothstep(.76,1.48,pos.y))*(1.-smoothstep(1.38,1.98,pos.y));
  }
  vec2 reedLight(vec3 pos) {
    float shade=reedCover(pos);
    float ahead=reedCover(pos+.41*uMarshSun);
    float beyond=reedCover(pos+1.04*uMarshSun);
    return vec2(1.48*(1.-.42*shade),(1.-.59*ahead)*(1.-.44*beyond)*(1.-.15*shade));
  }
`;

// Use the light colour after Three's shadow test, including for transmission.
// The opaque material has a free specularStrength slot for the margin mask.
export const wetlandDirect=/* glsl */`
  void reedDirect(const in IncidentLight light, const in vec3 point, const in vec3 n,
                  const in vec3 eye, const in vec3 coat, const in LambertMaterial mat,
                  inout ReflectedLight reflected) {
    float nv=dot(n,eye),nl=dot(n,light.direction),grazing=1.-abs(nv);
    vec3 scatter;
    float shine;
    if (vMapUv.x>.25) {
      float rim=grazing*grazing*smoothstep(-.46,.63,nl);
      scatter=vec3(max(0.,.17+.83*nl))+rim*vec3(1.,.73,.41);
      shine=rim*.032;
    } else {
      float incidence=nl*sign(nv),edge=mat.specularStrength;
      float facing=dot(eye,light.direction),forward=max(0.,-facing);
      float through=.105+max(-incidence,0.)*(.54+.43*forward)+edge*(.47+.37*forward);
      scatter=vec3(max(0.,incidence))+vec3(1.19,1.,.54)*through;
      shine=pow(max(0.,2.*nv*nl-facing),12.)*(.055+.16*grazing)+edge*.035;
    }
    reflected.directDiffuse+=light.color*BRDF_Lambert(mat.diffuseColor*scatter+shine);
  }
  #undef RE_Direct
  #define RE_Direct reedDirect
`;
