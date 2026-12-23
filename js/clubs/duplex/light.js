import * as T from 'three';
import { bindField, indoorMaterial, indoorNight } from '../../indoor-light/core.js';
import { contact, pool, roomField } from '../../indoor-light/field.js';
import { DOOR, stage } from './plan.js';
import { entranceBeams, stageSpots } from './lightBeams.js';
import { lightGLSL, shadeArchitecture } from './lightSurface.js';

const floors=new WeakMap(),dressed=new WeakSet();

function stoneMap() {
  const data=new Uint8Array(128*128*4);
  let seed=931;
  for(let i=0;i<data.length;i++) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    data[i]=seed>>>24;
  }
  const tex=new T.DataTexture(data,128,128);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.generateMipmaps=true;
  tex.minFilter=T.LinearMipmapLinearFilter;
  tex.magFilter=T.LinearFilter;
  tex.needsUpdate=true;
  return tex;
}

// A small moving occupancy mask, separate from the static bounce map.
// Reflecting two heights through this mask breaks up the LED reflections
// behind guests without drawing the character meshes a second time.
function silhouettes(main) {
  const n=128, data=new Uint8Array(n*n);
  const texture=new T.DataTexture(data,n,n,T.RedFormat);
  texture.minFilter=texture.magFilter=T.LinearFilter;
  texture.needsUpdate=true;
  const zone=main?new T.Vector4(-10,9,1/25,1/25):new T.Vector4(DOOR-6,-6,1/12,1/12);
  const r=n*zone.z*.31;
  function add(u,v) {
    const x=(u-zone.x)*zone.z*n-.5,z=(v-zone.y)*zone.w*n-.5;
    for(let i=Math.max(0,Math.floor(z-r));i<=Math.min(n-1,z+r);i++)
      for(let j=Math.max(0,Math.floor(x-r));j<=Math.min(n-1,x+r);j++){
        const value=Math.min(255,372*(1.-((x-j)**2+(z-i)**2)/(r*r)));
        if(value>data[i*n+j])data[i*n+j]=value;
      }
  }
  return {texture,zone,add,clear:()=>data.fill(0)};
}

export function duplexMaterial(root,mat,plan,clock) {
  const {i}=plan,main=i!==0;
  const field=main?roomField(-20,0,20,40):roomField(DOOR-6,-6,DOOR+6,7,1,16);
  for(const b of plan.blocks) {
    if(b.y>.1)continue;
    contact(field.paint,{u:b.u,v:b.v,w:b.w/2,d:b.d/2},0,b.h>1.8);
  }
  for(const {u,v,d,sign} of plan.bars)
    pool(field.paint,{u:u+.68*sign,v,w:.92,d:d/2,power:1});
  for(const {u,v,sign} of plan.seats)
    pool(field.paint,{u:u-1.24*sign,v,w:.18,d:.87,power:.79});
  for(const b of plan.blocks)if(b.kind==='cocktail')
    pool(field.paint,{u:b.u,v:b.v,w:.2,d:.2,power:.9});
  const mask=silhouettes(main),stone=stoneMap();
  const uniforms={
    ...bindField(field),dxClock:clock,dxNight:indoorNight,...(main?stageSpots(root):{}),
    dxStone:{value:stone},dxPeople:{value:mask.texture},dxZone:{value:mask.zone},
    dxOrigin:{value:root.position},dxBasis:{value:new T.Vector2(Math.cos(root.rotation.y),Math.sin(root.rotation.y))}
  };
  // One indirect source under the rear ceiling, behind the dance floor.
  // It reaches the player's normal material without modifying the avatar.
  let lamp;
  if(i!==3){
    lamp=new T.PointLight(main?0xffcdac:0xa088ff,main?5.4:5.7,6.4,1.66);
    if(main) lamp.position.set(stage[2][0],3.32,stage[2][1]-11.15);
    else lamp.position.set(DOOR+.68,2.93,-2.14);
    root.add(lamp);
  }
  floors.set(root,{i,main,uniforms,mask,lamp,entry:main?null:entranceBeams(root)});
  mat.addEventListener('dispose',()=>{
    floors.delete(root);
    mask.texture.dispose();
    stone.dispose();
    uniforms.indoorAtlas.value.dispose();
  });
  return indoorMaterial(mat,'dx-'+i,uniforms,shader=>shadeArchitecture(shader,i));
}

function shadeGuest(a,{i,main,uniforms}) {
  const mat=a.mat;
  // crowd() owns this clone. Its map is still replaced asynchronously by
  // the wardrobe loader. Do not patch either citizen or player source.
  if(!mat || mat===a.source || dressed.has(mat))return;
  dressed.add(mat);
  mat.customProgramCacheKey=()=> 'dx-person-'+mat.type+i;
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.fragmentShader=lightGLSL(i)+`
      uniform vec3 dxOrigin;
      uniform vec2 dxBasis;
      vec3 floorSpace(vec3 v) {
        return vec3(dxBasis.x*v.x-dxBasis.y*v.z,v.y,dxBasis.y*v.x+dxBasis.x*v.z);
      }
    `+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 toEye=floorSpace(vViewPosition*mat3(viewMatrix));
      vec3 p=floorSpace(cameraPosition-dxOrigin)-toEye;
      vec3 n=floorSpace(normal*mat3(viewMatrix)), eye=normalize(toEye);
      vec3 lit=illuminate(p,n);
      float rim=pow(1.-clamp(dot(n,eye),0.,1.),3.);
      float exposed=smoothstep(.03,1.55,p.y);
      vec3 glint;
      ${main?`
        float key=lambert(n,vec3(decks.x-p.x,3.-p.y,decks.y-p.z));
        glint=(edm?beamTint:gold)*key*(.23+.46*exposed)*(.68+.49*dxClock.y);
        glint+=violet*(.041+.126*max(0.,-n.x));
        glint+=lit*(.047+.081*exposed);
        lit+=pearl*(.14+.62*key)*max(n.y,0.)*exposed;
      `:`
        float key=lambert(n,vec3(door-p.x,3.3-p.y,-.92-p.z));
        glint=violet*(.088+.38*key)+gold*(.052+.11*max(0.,n.x));
      `}
      vec3 cloth=diffuseColor.rgb;
      outgoingLight=(cloth*lit+rim*glint+.021*lit*max(0.,n.y))*(.39+.61*exposed);
      #ifdef TONE_MAPPING
        outgoingLight/=max(1.,toneMappingExposure);
      #else
        outgoingLight*=mix(1.,.61,dxNight);
      #endif
      #include <opaque_fragment>`);
  };
  mat.needsUpdate=true;
}

function glass(root,{i,main,uniforms}) {
  for(const mesh of root.children) {
    const mat=mesh.material;
    // The contact shadows are transparent instances too. Only the glass
    // panels use an instanced box with per-panel tint.
    if(!mesh.isInstancedMesh||!mesh.instanceColor||mesh.geometry.type!=='BoxGeometry'
      ||!mat.isMeshBasicMaterial||!mat.transparent||mat.map)continue;
    indoorMaterial(mat,'dx-glass-'+i,uniforms,shader=>{
      const vary='varying vec3 paneP,paneN,paneEye;\n';
      shader.vertexShader=vary+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        paneN=normalize(mat3(instanceMatrix)*normal);
        paneP=(instanceMatrix*vec4(position,1.)).xyz;
        paneEye=(cameraPosition-modelMatrix[3].xyz)*mat3(modelMatrix)-paneP;
      `);
      shader.fragmentShader=vary+lightGLSL(i)+shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 eye=normalize(paneEye);
        vec3 r=reflect(-eye,paneN);
        float edge=pow(1.-min(1.,abs(dot(eye,paneN))),3.);
        vec3 refl=spec(r,edge);
        ${main?`
          vec3 toStage=vec3(decks.x,1.91,decks.y)-paneP;
          refl+=screenTint*.69*pow(max(0.,dot(normalize(toStage),r)),37.);
        `:`
          vec2 light=paneP.xz-vec2(door,0.)+r.xz*(3.04-paneP.y)/max(.09,r.y);
          light=vec2(abs(light.x)-.93,mod(light.y+.055,1.35)-.675);
          refl+=pearl*pool(light,vec2(.13,.21))*smoothstep(.0,.4,r.y)*1.5;
          refl+=violet*.36*band(paneP.z+.2,.94)*band(r.y-.17,.13);
        `}
        outgoingLight=.096*outgoingLight+refl;
        diffuseColor.a=clamp(.092+.26*edge+.41*refl.r,.09,.62);
        #include <opaque_fragment>`);
    });
  }
}

export function lightFloor(f,t,energy,q) {
  const state=floors.get(f.root);
  if(!state)return;
  const {main,mask,lamp,entry}=state;
  if(!state.ready){
    glass(f.root,state);
    state.ready=true;
  }
  if(main&&lamp) {
    lamp.position.x=stage[2][0]+.68+1.46*Math.sin(t*.74);
    lamp.intensity=4.72+1.84*energy;
  } else entry?.(t);
  const people=f.crowd?.people;
  if(!people?.length&&!state.occupied)return;
  mask.clear();
  state.occupied=!!people?.length;
  if(people?.length) {
    if(q)mask.add(q.u,q.v);
    for(const a of people) {
      shadeGuest(a,state);
      if(!a.c.group.visible)continue;
      mask.add(a.u,a.v);
    }
  }
  mask.texture.needsUpdate=true;
}
