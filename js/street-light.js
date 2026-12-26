// Local height field shared by paving, near glazing and the far facade.
// Red is ground occlusion. G and B are roof and foundation height with a
// common origin. Work on a snapped patch and reuse the image between moves.
import * as THREE from 'three';
import { CHUNK } from './config.js';
import { survivingRoof } from './damage-cover.js';
import { renderDetail } from './miru-material.js';

const SPAN=192, PX=768;
const trunks=[];
let rootStamp, lastRoots, lastCuts;

// One soft contact stamp for both planted rows and the generated forest.
// The collision grid supplies actual roots, including lean, cuts and road
// trimming. Reuse the ground field's red channel and its existing texture read.
function paintRoots(ctx,n) {
  if (!n) return;
  if (!rootStamp) {
    rootStamp=document.createElement('canvas');
    rootStamp.width=rootStamp.height=32;
    const brush=rootStamp.getContext('2d');
    const fade=brush.createRadialGradient(16,16,0,16,16,16);
    fade.addColorStop(0,'rgb(255,0,0)');
    fade.addColorStop(.24,'rgba(230,0,0,.98)');
    fade.addColorStop(.48,'rgba(132,0,0,.63)');
    fade.addColorStop(1,'rgba(60,0,0,0)');
    brush.fillStyle=fade;
    brush.fillRect(0,0,32,32);
  }
  for(let i=0;i<3*n;i+=3) {
    const r=.49+3.1*trunks[i+2];
    ctx.drawImage(rootStamp,trunks[i]-r,trunks[i+1]-r,2*r,2*r);
  }
}
const center=new THREE.Vector4(), step=new THREE.Vector4();
export const townUniforms={
  uTownField:{value:null}, uTownOrigin:{value:center}, uFoot:{value:step},
};
// An optional local light layer can paint wall reflectance from the very
// same clipped, damage-aware footprints, without scanning city chunks twice.
export const wallPalettes = new WeakMap();
let ctx, checked=-Infinity, refreshed=-Infinity, lastCount=-1, lastDamage=0;
export function updateStreetLight(world,eye,player,now) {
  const pos=player?.pos;
  step.w=0;
  if (pos && player.grounded && !player.inCar) step.set(pos.x,player.y,pos.z,1);
  if (!renderDetail.value || !world?.city?.chunkIndex) {center.w=0; return;}
  const x=32*Math.round(eye.x/32),z=32*Math.round(eye.z/32);
  const palette=wallPalettes.get(world);
  const damage=world.interiors?.damageVersion ?? 0;
  const changed=damage!==lastDamage;
  const shift=changed||!center.w||x!==center.x||z!==center.z||palette?.dirty||world.treeCuts!==lastCuts;
  if(!shift && now-checked<750) return;
  if(shift && !changed && center.w && Math.hypot(x-center.x,z-center.z)<64 && now-refreshed<450) return;
  checked=now;
  const buildings=new Set(),props=new Set();
  for(let i=Math.floor((x-96)/CHUNK); i<=Math.floor((x+96)/CHUNK); i++)
    for(let j=Math.floor((z-96)/CHUNK); j<=Math.floor((z+96)/CHUNK); j++) {
      const cell=world.city.chunkIndex.get(i+','+j);
      if(!cell) continue;
      for(const b of cell.buildings??[]) {
        if(!b.o?.length || b.y>.5 || b.t==='roof') continue;
        buildings.add(b);
      }
      for(const f of cell.furniture??[]) {
        if(f.p?.[0] && Math.abs(f.p[0][0]-x)<97 && Math.abs(f.p[0][1]-z)<97) props.add(f);
      }
    }
  const n=world.trunks?.near(x,z,98,undefined,trunks) ?? 0;
  let roots=n;
  // A streamed replacement can keep the count but move a trunk.
  for(let i=0;i<n*3;i++) roots=(Math.imul(roots,31)+Math.round(trunks[i]*32))|0;
  const count=buildings.size*4096+props.size;
  if(!shift && count===lastCount && roots===lastRoots) return;
  if(!ctx) {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=PX;
    ctx=canvas.getContext('2d');
    if(!ctx) return;
    const texture=new THREE.CanvasTexture(canvas);
    texture.generateMipmaps=false;
    texture.minFilter=THREE.LinearFilter;
    texture.flipY=false;
    townUniforms.uTownField.value=texture;
  }
  refreshed=now;lastCount=count;lastDamage=damage;
  lastRoots=roots;lastCuts=world.treeCuts;
  const k=PX/SPAN, y=world.terrain.heightAt(x,z);
  center.set(x,y,z,1/SPAN);
  ctx.setTransform(1,0,0,1,0,0);
  ctx.fillStyle='black';ctx.fillRect(0,0,PX,PX);
  ctx.setTransform(k,0,0,k,PX/2-x*k,PX/2-z*k);
  const encode=h=>Math.max(1,Math.min(255,Math.round((h-y+32)*2)));
  const walls=new Path2D(), footprints=[];
  for(const b of buildings) {
    const [a,c]=b.o[0];
    const g=world.terrain.heightAt(a,c);
    const model=world.interiors?.models?.get(b._id);
    const shape=model?.damaged ? survivingRoof(model) : new Path2D();
    if (!model?.damaged) for(const ring of [b.o,...(b.i??[])]) {
      if(!ring.length) continue;
      shape.moveTo(...ring[0]);
      for(let j=1;j<ring.length;j++) shape.lineTo(...ring[j]);
      shape.closePath();
    }
    walls.addPath(shape);
    footprints.push([shape,encode(g+(b.h||7)),encode(g),b]);
  }
  ctx.lineJoin='round';
  // Lay down the falloff once per patch. Bilinear filtering at a quarter
  // metre per texel then smooths the profile with a single texture read.
  for(const [w,r] of [[5.2,12],[4.3,23],[3.4,36],[2.6,53],[1.9,75],[1.3,99],[.85,126],[.46,157]]) {
    ctx.strokeStyle='rgb('+r+',0,0)';
    ctx.lineWidth=w;ctx.stroke(walls);
  }
  for(const f of props) {
    const [px,pz]=f.p[0];
    const radius=f.k==='bench'?1.45:f.k? .59 : 1.52;
    const gradient=ctx.createRadialGradient(px,pz,0,px,pz,radius);
    gradient.addColorStop(0,'rgb(225,0,0)');
    gradient.addColorStop(.32,'rgba(151,0,0,.91)');
    gradient.addColorStop(1,'rgba(84,0,0,0)');
    ctx.fillStyle=gradient;
    ctx.fillRect(px-radius,pz-radius,radius*2,radius*2);
  }
  paintRoots(ctx,n);
  for(const [shape,roof,base] of footprints) {
    ctx.fillStyle='rgb(184,'+roof+','+base+')';
    ctx.fill(shape,'evenodd');
  }
  townUniforms.uTownField.value.needsUpdate=true;
  palette?.paint(footprints,center,SPAN);
}

export const FIELD = /* glsl */ `
  uniform vec4 uTownOrigin;
  uniform sampler2D uTownField;
  uniform vec4 uFoot;
`;
export const CONTACT = /* glsl */ `
  if ((uTownOrigin.w>0. || uFoot.w>0.) && length(vViewPosition)<72.) {
    vec3 atcPoint = cameraPosition - vViewPosition * mat3(viewMatrix);
    vec2 patchUV = .5+(atcPoint.xz-uTownOrigin.xz)*uTownOrigin.w;
    float edge = max(abs(patchUV.x-.5),abs(patchUV.y-.5));
    float ao = 0.;
    if (uTownOrigin.w>0.) {
      ao = texture2D(uTownField,patchUV).r;
      ao *= 1.-smoothstep(.405,.495,edge);
    }
    float dist = length(atcPoint.xz-uFoot.xz);
    float soles = uFoot.w*(1.-smoothstep(.12,.6,abs(atcPoint.y-uFoot.y))) *
      (.36*exp(-dist*dist*4.8)+.53*exp(-dist*dist*21.));
    diffuseColor.rgb *= (1.-.77*ao*(1.-smoothstep(54.,72.,length(vViewPosition))))*(1.-soles);
  }
`;

// Trace short rays into real opposite footprints. Estimate window spacing
// from wall height. The fallback handles long rays, holes and open sky.
export const TOWN_GLASS = /* glsl */ `
  vec3 townGlass(vec3 p, vec3 ray, vec3 sky, vec3 fallback) {
    vec3 offset=p-uTownOrigin.xyz;
    vec2 origin=offset.xz*uTownOrigin.w+.5;
    float d=2.1;
    for(int i=0;i<11;i++) {
      d+=1.75+.56*float(i);
      vec2 uv=origin+ray.xz*d*uTownOrigin.w;
      if(max(abs(uv.x-.5),abs(uv.y-.5))>.488) break;
      vec2 wall=texture2D(uTownField,uv).gb*127.5-32.;
      float y=offset.y+ray.y*d;
      if(wall.x>wall.y+1.6 && y<wall.x && y>wall.y-.35) {
        float v=fract((y-wall.y)/3.3);
        float u=fract(dot(p.xz+ray.xz*d,vec2(.73,.83))*.33);
        float bay=smoothstep(.04,.13,min(u,1.-u))*smoothstep(.13,.21,min(v,1.-v));
        float bar=1.-smoothstep(.012,.036,abs(u-.5));
        vec3 col=mix(vec3(.58,.50,.40),vec3(.078,.113,.156),bay*(1.-bar*.75));
        return mix(fallback,sky*col,.83*(1.-smoothstep(30.,54.,length(p-cameraPosition))));
      }
    }
    return fallback;
  }
`;
