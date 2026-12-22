import * as THREE from 'three';
import { nightLighting, compositeFragment } from './postfx.js';

// The lamp map supplies diffuse light. Reproject the actual lamp heads onto
// polished paving, breaking up the glints at the joints between setts.
const fragment = `
uniform vec2 uGas[32];
uniform int uHeads;
uniform float uDusk;
float cobbleHash(vec2 q){
  vec3 c=fract(vec3(q.xyx)*vec3(.1031,.103,.0973));
  c+=dot(c,c.yzx+33.33);
  return fract((c.x+c.y)*c.z);
}
vec3 oldTown(vec3 c,vec3 p,vec3 n) {
  vec2 q=p.xz+vec2(95620.,6180.);
  float d=length(q);
  float nearSq=1.-smoothstep(100.,230.,d);
  float ground=1.-smoothstep(193.6,194.3,p.y);
  float wall=1.-smoothstep(.2,.82,abs(n.y));
  float low=1.-smoothstep(195.,213.,p.y);
  float grey=dot(c,vec3(.24,.65,.11));
  // Amber bounce from the shops along the arcades. Keep recesses dark.
  vec3 base=c;
  float high=1.-smoothstep(205.,224.,p.y);
  float lift=(1.-smoothstep(.004,.069,grey))*(.21+.79*high);
  float street=1.-smoothstep(195.,206.,p.y);
  float patio=1.-smoothstep(0.,8.,abs(q.y+min(q.x*.38,q.x*.68)-18.5));
  patio*=smoothstep(-15.,0.,q.x)*(1.-smoothstep(31.,44.,q.x));
  float arcade=(1.-smoothstep(0.,8.,abs(q.x-.315*q.y-40.9)))
    *smoothstep(-50.,-40.,q.y)*(1.-smoothstep(-7.,-1.,q.y));
  float shade=.68+.32*cos(q.x*1.41+q.y*.87);
  float shopLight=(patio+arcade)*shade*street;
  c+=vec3(.078,.034,.005)*shopLight;
  c*=1.+lift*vec3(.72,.48,.43);
  c*=1.+wall*lift*vec3(.88,.52,.11)*(.5+low*.67);
  c*=mix(vec3(1.),vec3(1.05,.96,.8),wall*smoothstep(.04,.18,grey));
  if(d<110. && ground>0. && abs(n.y)>.56 && p.y>190.) {
    vec2 axis=normalize(uCamPos.xz-p.xz+vec2(.0001));
    float angle=clamp((uCamPos.y-p.y)/max(length(uCamPos.xz-p.xz),1.),.14,2.);
    vec2 g=mat2(.899,.438,-.438,.899)*q/vec2(.36,.246);
    g.x+=.5*mod(floor(g.y),2.);
    float stone=cobbleHash(floor(g));
    vec2 f=abs(fract(g)-.5);
    float seam=1.-.24*smoothstep(.34,.5,max(f.x,f.y));
    float shine=0.;
    for(int i=0;i<32;i++){
      if(i>=uHeads)break;
      vec2 dp=q-uGas[i];
      float across=dot(dp,vec2(-axis.y,axis.x));
      float along=dot(dp,axis);
      float a=along-3.7/angle;
      float w=.82+.079*abs(along);
      float l=1.+a*a*.017+across*across/(w*w);
      shine+=1./(l*l);
    }
    float grain=mix(.36,1.33,stone)*seam;
    c*=.81+grain*.26;
    c+=vec3(.37,.131,.021)*shine*grain*ground*(1.-smoothstep(86.,110.,d));
  }
  c *= vec3(.92,.878,.82);
  return mix(base,c,uDusk*nearSq);
}`;

export function oldTownLight(scene,pools){
  let mat, version=-1;
  const heads=Array.from({length:32},()=>new THREE.Vector2());
  const u={uDusk:{value:0},uHeads:{value:0},uGas:{value:heads}};
  const layer={
    prepare(post){
      if(!mat){
        const src=compositeFragment();
        mat=new THREE.ShaderMaterial({
          name:'Old Town lanterns',vertexShader:post.compositeMat.vertexShader,
          fragmentShader:src.replace('vec3 worldAt(float d)',fragment+'\nvec3 worldAt(float d)')
            .replace('c += lamp;',`c += lamp;
              if(useLamp){
                vec3 normal=cross(dFdx(world),dFdy(world));
                if(sceneD<.99999)c=oldTown(c,world,normalize(normal));
              }`),
          uniforms:{...post.compositeMat.uniforms,...u},depthTest:false,depthWrite:false,
        });
      }
      return mat;
    },
  };
  function off(){if(nightLighting.get(scene)===layer)nightLighting.delete(scene);}
  return {
    update(night,blend){
      u.uDusk.value=blend*THREE.MathUtils.smoothstep(night,.21,.94);
      if(u.uDusk.value<=0){ off(); return; }
      if(!nightLighting.has(scene))nightLighting.set(scene,layer);
      const m=pools.glows.instanceMatrix;
      if(version===m.version)return;
      version=m.version;
      let j=0;
      for(let i=0;i<pools.glows.count&&j<heads.length;i++){
        const x=m.array[i*16+12]+95620,z=m.array[i*16+14]+6180;
        if(x*x+z*z<88*88)heads[j++].set(x,z);
      }
      u.uHeads.value=j;
    },
    dispose(){off();mat?.dispose();},
  };
}
