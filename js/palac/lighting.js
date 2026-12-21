import * as THREE from 'three';
import { C,S,H,rotunda } from './plan.js';
import { bake,relight,width,height } from './irradiance.js';
import { Fixtures } from './lighting-fixtures.js';
import { floorMirror } from './reflection.js';
import { stone,finishes,panes } from './surfaces.js';

// Pack the finish into the first UV component so the shopfronts and
// metalwork remain in their original draw calls.
export const finishesByName={oak:1,brushed:2,brass:3,pillar:4,walnut:5};

const varyings=`
  varying vec3 mallP;
  varying vec3 mallEye;
  varying float coating;
  varying float columnAngle;
`;
const common=`
  uniform float mallNight;
  uniform vec3 mallSun;
  uniform sampler2D mallLights;
  uniform sampler2D mallPower;

  const float storey=${H};
  const vec2 centre=vec2(${rotunda.u},${rotunda.v});
  const float radius=${rotunda.r};
  const vec3 amber=vec3(1.,.715,.435);
  vec3 unitVector(vec3 a){return a*inversesqrt(max(dot(a,a),1.e-24));}
  float sq(float x){return x*x;}
  float noise(vec2 p){
    vec3 a=fract(p.xyx*vec3(.1031,.103,.0973));
    a+=dot(a,a.yzx+33.33);
    return fract((a.x+a.y)*a.z);
  }
  float grain(vec2 p){
    vec2 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(noise(i),noise(i+vec2(1,0)),f.x),
               mix(noise(i+vec2(0,1)),noise(i+1.),f.x),f.y);
  }
  vec4 lightAt(vec2 p,float level){
    vec2 q=p+vec2(11.,2.);
    if(q.y>=68.)q=vec2(q.y+126.,q.x-120.);
    q.y+=clamp(level,0.,2.)*72.;
    return texture2D(mallLights,q/vec2(332.,216.));
  }
  float ring(vec2 p,float r,float w){
    return 1.-smoothstep(.0,w,abs(length(p-centre)-r));
  }
  float downlight(vec2 p,float level){
    vec2 cell=floor(p/3.2)+vec2(4.,64.*clamp(level,0.,2.));
    return texture2D(mallPower,(cell+.5)/vec2(64.,224.)).r;
  }
  float ringPower(vec2 p,float level){
    vec2 q=p-centre;
    if(abs(length(q)-radius)>5.)return 1.;
    float sector=floor(fract(atan(q.y,q.x)/6.2831853)*64.);
    return texture2D(mallPower,vec2(sector+.5,192.5+clamp(level,0.,2.))/vec2(64.,224.)).r;
  }
  float grid(vec2 p,float blur){
    vec2 g=abs(fract(p/1.48+.5)-.5)*1.48;
    return smoothstep(.032,.105+blur,min(g.x,g.y));
  }
  float ledge(vec2 p){
    return ring(p,radius+.24,.19)+ring(p,radius+2.23,.14);
  }
`;

function decorate(material,uniforms,key,fragment){
  material.customProgramCacheKey=()=> 'palac-'+key;
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader=varyings+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec3 pos=position;
      #ifdef USE_INSTANCING
        pos=(instanceMatrix*vec4(pos,1.)).xyz;
      #endif
      vec3 ray=(modelViewMatrix*vec4(pos,1.)).xyz*mat3(modelViewMatrix);
      mallP=vec3(pos.x,-pos.z,pos.y);
      columnAngle=uv.y*.52359878;
      mallEye=vec3(ray.x,-ray.z,ray.y);
      #ifdef USE_INSTANCING
        coating=6.;
      #else
        coating=uv.x;
      #endif
    `);
    shader.fragmentShader=varyings+common+fragment+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 n=unitVector(cross(dFdx(mallP),dFdy(mallP)));
      vec3 eye=unitVector(mallEye);
      diffuseColor=finish(diffuseColor,mallP,n,eye,reflect(eye,n));
      diffuseColor.rgb*=exp2(-1.54*mallNight);
    `);
  };
}

// Keep the shops' own textures, leather, fabric and metal response. Sample
// the same floor atlas as the arcade after those details have been applied.
function shopFinish(material,uniforms,key){
  const finish=material.onBeforeCompile;
  material.customProgramCacheKey=()=> 'palac-shops-'+key;
  material.onBeforeCompile=shader=>{
    finish.call(material,shader);
    Object.assign(shader.uniforms,uniforms);
    const position='varying vec3 shopP;\n';
    shader.vertexShader=position+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      shopP=vec3(position.x,-position.z,position.y);
    `);
    shader.fragmentShader=position+common+shader.fragmentShader.replace('#include <alphamap_fragment>',`
      #include <alphamap_fragment>
      float level=floor((shopP.z+.07)/storey);
      float elevation=shopP.z-level*storey;
      vec4 field=lightAt(shopP.xy,level);
      vec3 normalShop=unitVector(cross(dFdx(shopP),dFdy(shopP)));
      float edge=1.-.44*field.r*exp(-max(0.,elevation)*2.8);
      float sky=(1.-mallNight)*(.14+.24*field.b);
      vec3 bounce=vec3(.31,.28,.26)+sky+vec3(1.,.844,.677)*field.g*.81;
      float fixture=downlight(shopP.xy,level);
      bounce*=.83+.17*fixture;
      bounce*=edge*(.92+.08*normalShop.z);
      ${key==='boutique'?'if(abs(surfaceId-5.)<.5)bounce=vec3(1.72,1.51,1.27);':
        'bounce=mix(bounce,vec3(1.33),smoothstep(3.12,3.54,elevation));'}
      diffuseColor.rgb*=bounce*exp2(-1.54*mallNight);
    `);
  };
}

export function lighting(batch) {
  const materials=batch.materials,lamps=[];
  const map=new THREE.DataTexture(new Uint8Array(4),1,1);
  map.needsUpdate=true;
  map.minFilter=map.magFilter=THREE.LinearFilter;
  let worker;
  const sun=batch.scene.children.find(c=>c.isDirectionalLight);
  const uniforms={
    mallNight:{value:0},mallDetail:{value:false},mallSun:{value:new THREE.Vector3()},
    mallProject:{value:new THREE.Matrix4()},mallMirror:{value:null},mirrorLevel:{value:-1},
    mallLights:{value:map},
  };
  const mirror=floorMirror(batch,uniforms);
  const fixtures=new Fixtures(batch,item=>{
    if(item.address!=null)power.value.needsUpdate=true;
    const tex=uniforms.mallLights.value;
    if(item.pools&&tex!==map){
      for(const pool of item.pools)relight(tex.image.data,lamps,pool,fixtures.items);
      tex.needsUpdate=true;
    }
    mirror.invalidate();
  });
  const power=uniforms.mallPower={value:new THREE.DataTexture(fixtures.power,64,224)};
  power.value.needsUpdate=true;
  for(const [key,base,fragment] of [['hall','in',finishes],['tile','in',stone],['pane','glass',panes]]){
    const material=materials[key]=materials[base].clone();
    decorate(material,uniforms,key,fragment);
  }
  materials.strip=materials.light.clone();
  materials.lettering=materials.sign.clone();
  return {
    lamps,mirror,fixtures,power,
    shop:(material,key)=>shopFinish(material,uniforms,key),
    complete(){
      fixtures.finish();
      const boxes=new Set();
      for(const row of batch.solids.cells.values())for(const box of row){
        if(box.kind==='wall'&&box.y>=-.18)boxes.add(box);
      }
      function install(data){
        worker?.terminate();
        worker=null;
        if(fixtures.closed)return;
        for(const lamp of lamps)if(fixtures.items.get(lamp.id)?.off)relight(data,lamps,lamp,fixtures.items);
        const tex=new THREE.DataTexture(data,width,height);
        tex.minFilter=tex.magFilter=THREE.LinearFilter;
        tex.needsUpdate=true;
        uniforms.mallLights.value.dispose();
        uniforms.mallLights.value=tex;
      }
      // A single short-lived job per streamed mall. Keep rendering with
      // neutral light until the whole atlas is available.
      const fallback=()=>install(bake(boxes,lamps));
      try {
        worker=new Worker(new URL('./lighting-worker.js',import.meta.url),{type:'module'});
        worker.onmessage=e=>install(e.data);
        worker.onerror=fallback;
        worker.postMessage({boxes,lamps});
      }catch{fallback();}
    },
    update(night,detail) {
      uniforms.mallNight.value=night;
      uniforms.mallDetail.value=!!detail;
      // The outdoor iris opens from .86 to 2.5 at night. Keep the electric
      // fittings at a constant apparent brightness as daylight disappears.
      const k=Math.pow(.86/2.5,night);
      materials.strip.color.setRGB(3.41,2.36,1.52).multiplyScalar(k);
      materials.lettering.color.setScalar(1.28*k);
      if(sun){
        const x=sun.position.x-sun.target.position.x,z=sun.position.z-sun.target.position.z;
        const h=Math.max(1,sun.position.y-sun.target.position.y);
        uniforms.mallSun.value.set((C*x-S*z)/h,(-S*x-C*z)/h,Math.min(1,sun.intensity/2.9)*(1-night));
      }
    },
    dispose(){
      worker?.terminate();
      fixtures.dispose();
      power.value.dispose();
      mirror.dispose();
      uniforms.mallLights.value?.dispose();
    },
  };
}
