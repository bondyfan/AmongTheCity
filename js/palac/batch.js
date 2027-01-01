import * as THREE from 'three';
import { finishesByName,lighting } from './lighting.js';
import { lettering,paving,grating } from './street-finishes.js';
import { streetGlass } from './street-glass.js';
import { BASE,C,S,H,sides } from './plan.js';
import { indoorProfile } from '../indoor-light/profiles.js';
import { roomField,contact } from '../indoor-light/field.js';
import { lightTexture } from '../indoor-light/core.js';
import { parking } from './garage-plan.js';
import { panels } from './breach.js';
import { deferSheet } from '../loading/mobile-sheet.js';

const interior={in:'hall',light:'strip',glass:'pane',sign:'lettering'};

// Bake only ground contacts. The live circuit texture stays separate so
// breaking a fluorescent tube never has to rebake the parked cars or walls.
function garageFloor(batch) {
  const field=roomField(Math.min(...parking.map(r=>r[0])),Math.min(...parking.map(r=>r[1])),
    Math.max(...parking.map(r=>r[2])),Math.max(...parking.map(r=>r[3])));
  const seen=new Set();
  for(const row of batch.solids.cells.values())for(const b of row) {
    if(b.y> -H+.18 || b.top< -H+.18 || b.kind==='slab' || b.rayOnly || b.raised || seen.has(b))continue;
    seen.add(b);
    contact(field.paint,b,0,b.top> -H+1.5);
  }
  const parkingContact=lightTexture(field.data,field.width,field.height);
  const material=batch.materials.resin;
  material.addEventListener('dispose',()=>parkingContact.dispose());
  indoorProfile(material,'parking-resin',{parkingContact,parkingBounds:field.bounds,mallPower:batch.lighting.power});
}

// One atlas per visit. All text here is typeset locally, including the fasciae.
function atlas() {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=2048;
  const ctx=canvas.getContext('2d'),slots=new Map();
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.anisotropy=4;
  const css=c=>'#'+c.toString(16).padStart(6,'0');
  const font='bold 31px Arial, sans-serif';
  function draw(text,bg,ink,x,y) {
    ctx.fillStyle=css(bg);ctx.fillRect(x,y,408,42);
    ctx.font=font;
    ctx.fillStyle=css(ink);ctx.textBaseline='middle';ctx.textAlign='center';
    ctx.fillText(text,x+204,y+22,388);
  }
  const labels=deferSheet(texture,()=>{ for(const label of labels) draw(...label); }) ? [] : null;
  return {texture,slot(text,bg,ink) {
    const key=[text,bg,ink].join('/');
    if(slots.has(key))return slots.get(key);
    const n=slots.size, x=(n%5)*408,y=Math.floor(n/5)*42;
    if(labels) labels.push([text,bg,ink,x,y]);
    if(!labels || canvas.width) draw(text,bg,ink,x,y);
    else ctx.font=font;
    const half=Math.min(199,ctx.measureText(text).width/2+12);
    const uv=[(x+204-half)/2048,1-(y+40)/2048,(x+204+half)/2048,1-(y+2)/2048];
    slots.set(key,uv);texture.needsUpdate=true;
    return uv;
  }};
}

export class Batch {
  constructor(scene,solids,world) {
    this.scene=scene;
    this.solids=solids;
    this.panelIndex=0;
    this.root=new THREE.Group();
    this.root.name='Palác Pardubice';
    this.root.position.set(788.6,BASE,-484.3);
    this.root.rotation.y=Math.atan2(S,C);
    scene.add(this.root);
    this.atlas=atlas();
    const flags={vertexColors:true,side:THREE.DoubleSide};
    this.materials={
      brand:lettering(),paving:paving(),grating:grating(),
      enamel:new THREE.MeshStandardMaterial({...flags,metalness:.22,roughness:.34,emissive:0x0b0c28}),
      stone:new THREE.MeshLambertMaterial(flags),
      mirror:new THREE.MeshStandardMaterial({...flags,metalness:.67,roughness:.13,envMapIntensity:1.04}),
      glass:new THREE.MeshBasicMaterial({...flags,transparent:true,opacity:.22,depthWrite:false,forceSinglePass:true}),
      in:new THREE.MeshBasicMaterial(flags),
      light:new THREE.MeshBasicMaterial(flags),
      sign:new THREE.MeshBasicMaterial({...flags,side:THREE.FrontSide,map:this.atlas.texture}),
    };
    this.street=streetGlass(this,world);
    this.lighting=lighting(this);
    const power={mallPower:this.lighting.power};
    indoorProfile(this.materials.in,'parking-concrete',power);
    indoorProfile(this.materials.light,'parking-lights',power);
    this.materials.parkingSign=indoorProfile(this.materials.sign.clone(),'parking-sign',power);
    this.materials.in.onBeforeCompile=shader=>interiorFinish(shader,this.lighting.power);
    this.colors=new Map();
    this.data={};
  }
  quad(a,b,c,d,color,m='in',k=1,uv) {
    const coat=finishesByName[m]??0;
    if(coat)m='in';
    const out=this.data[m]??={p:[],c:[],uv:[],i:[]};
    if(!this.colors.has(color))this.colors.set(color,new THREE.Color(color));
    const col=this.colors.get(color),i=out.p.length/3;
    this.fittings?.record(out,out.p.length,color);
    for(const p of [a,b,c,d]) {
      out.p.push(p[0],p[2],-p[1]);const shade=!coat && m==='in' && a[2]!==c[2] && p[2]===a[2] ? k*.72 : k;
      out.c.push(col.r*shade,col.g*shade,col.b*shade);
    }
    out.i.push(i,i+1,i+2,i,i+2,i+3);
    if(coat===finishesByName.pillar){
      // Interpolate the angular coordinate around the twelve-sided column.
      const i=uv[0];
      out.uv.push(coat,i,coat,i+1,coat,i+1,coat,i);
    }else if(m==='in')out.uv.push(coat,0,coat,0,coat,0,coat,0);
    else if(uv)out.uv.push(uv[0],uv[1],uv[2],uv[1],uv[2],uv[3],uv[0],uv[3]);
  }
  box(u,v,y,w,d,h,col,m='in',solid=false) {
    if(w<=0||d<=0||h<=0)return;
    if(this.fittings&&!this.solids.fixture && (solid===true || !solid) &&
       (this.facade && m!=='lamp' && m!=='light' && (solid || Math.max(w,d,h)>.65) ||
        !this.facade && Math.min(w,d)<.45 && Math.max(w,d)>1.3 && h>1.3 && (solid || m==='in')))
      return panels(this,u,v,y,w,d,h,col,m,solid);
    if(solid)this.solids.add(u,v,y,w,d,h,solid===true?'wall':solid);
    else if(this.solids.fixture)this.solids.add(u,v,y,w,d,h).rayOnly=true;
    const a=u-w/2,b=u+w/2,l=v-d/2,r=v+d/2,t=y+h;
    const p=[a,l,y],q=[b,l,y],s=[b,r,y],z=[a,r,y],P=[a,l,t],Q=[b,l,t],T=[b,r,t],Z=[a,r,t];
    const fixture=m==='lamp'||m==='garage'||m==='tunnel'?m:null;
    const start=fixture?this.lighting.fixtures.mark():0;
    if(fixture)m='light';
    this.quad(P,Q,T,Z,col,m);
    if(m==='tile')m='in';
    const lit=m==='in';
    this.quad(z,s,q,p,col,m,lit?.79:1);
    this.quad(p,q,Q,P,col,m,lit?.91:1);
    this.quad(s,z,Z,T,col,m,lit?.84:1);
    this.quad(q,s,T,Q,col,m,lit?.74:1);
    this.quad(z,p,P,Z,col,m,lit?.8:1);
    if(fixture)this.lighting.fixtures.lamp(fixture,u,v,y,w,d,h,start);
  }
  sign(u,v,y,side,w,h,text,bg=0x203248,ink=0xffffff) {
    const [a,b]=sides[side],uv=this.atlas.slot(text,bg,ink);
    const len=Math.min(w,h*(uv[2]-uv[0])/(uv[3]-uv[1]));
    const h2=Math.min(h,len*(uv[3]-uv[1])/(uv[2]-uv[0])*1.34);
    const p=(s,k)=>[u-b*len*s/2,v+a*len*s/2,y+h2*k/2];
    this.quad(p(-1,-1),p(1,-1),p(1,1),p(-1,1),0xffffff,'sign',1,uv);
  }
  flush(name,level=-1,shops=false) {
    const group=new THREE.Group();group.name=name;
    for(const [m,o] of Object.entries(this.data)) {
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(o.p,3));
      g.setAttribute('color',new THREE.Float32BufferAttribute(o.c,3));
      if(m==='light'||m==='coco')this.lighting.fixtures.flush(m,g.attributes.color);
      if(o.uv.length)g.setAttribute('uv',m==='in'?new THREE.Uint8BufferAttribute(o.uv,2):new THREE.Float32BufferAttribute(o.uv,2));
      g.setIndex(o.i);
      if(m==='stone'||m==='mirror'||m==='paving'||m==='enamel'||m==='grating')g.computeVertexNormals();
      if(m==='resin')garageFloor(this);
      const key=level<0 ? (m==='sign'?'parkingSign':m) : level===3&&m==='sign'?m:(interior[m]??m);
      const mesh=new THREE.Mesh(g,this.materials[key]);
      if(level>=0)this.lighting.mirror.include(g,m,shops);
      this.fittings?.bind(o,g.attributes.position,group);
      if(m==='tile')mesh.onBeforeRender=this.lighting.mirror.render;
      if(m==='streetGlass'){
        // Draw the far side before interior glazing and the near side last.
        const back=new THREE.Mesh(g,this.materials.streetBack);
        back.renderOrder=-2;
        group.add(back);
        mesh.renderOrder=2;
        mesh.onBeforeRender=this.street.render;
      }
      mesh.receiveShadow=m==='stone'||m==='paving';
      group.add(mesh);
    }
    this.root.add(group);this.data={};
    return group;
  }
  dispose() {
    this.root.removeFromParent();
    this.root.traverse(o=>{o.geometry?.dispose();if(o.isInstancedMesh)o.dispose();});
    this.lighting.dispose();
    this.street.dispose();
    this.materials.brand.map.dispose();
    this.atlas.texture.dispose();
    for(const m of Object.values(this.materials))m.dispose();
  }
}

// Local metres before the scene rotation. The soft pools are fixed to the
// lights on the two gallery axes, so a long view doesn't need point lights.
function interiorFinish(shader,power) {
  shader.uniforms.mallPower=power;
  shader.vertexShader='varying vec3 mallP;\n'+shader.vertexShader.replace(
    '#include <begin_vertex>','#include <begin_vertex>\nmallP=position;');
  shader.fragmentShader='uniform sampler2D mallPower;\nvarying vec3 mallP;\n'+shader.fragmentShader.replace(
    '#include <color_fragment>',`#include <color_fragment>
    vec2 p=vec2(mallP.x,-mallP.z);
    float h=mod(mallP.y+.07,5.2);
    float axis=p.y>32. ? p.x-146. : p.y-21.;
    float t=p.y>32. ? p.y : p.x;
    float beam=exp(-0.2*pow(abs(abs(axis)-4.),2.));
    float glow=beam*(.85+.15*cos(t*1.5708));
    float gain=.73+.22*glow+.07*cos(axis*.39);
    if(h<.13){
      vec2 uv=p/1.35;
      vec2 edge=abs(fract(uv+.5)-.5);
      vec2 aa=max(fwidth(uv),vec2(.0001));
      vec2 line=1.-smoothstep(vec2(0.),aa+.008,edge);
      float tile=fract(sin(dot(floor(uv),vec2(4.21,17.41)))*314.23);
      gain*=.96+.06*tile-.15*max(line.x,line.y)*max(0.,1.-max(aa.x,aa.y)*4.);
      gain+=.08*sin(p.x*1.5)*sin(p.y*.54)+.085*glow;
    }
    if(h>4.65)gain=.61+.34*glow;
    if(mallP.y<0. && p.y>=0. && p.y<199.){
      vec2 bay=floor(p/8.);
      vec2 delta=p-(bay*8.+4.);
      float power=texture2D(mallPower,(bay+vec2(.5,196.5))/vec2(64.,224.)).r;
      if(p.y>145.99){
        float segment=floor(p.y*.25+.5);
        vec2 pair=texture2D(mallPower,vec2(segment+.5,215.5)/vec2(64.,224.)).rg;
        power=p.x<131.4?pair.x:pair.y;
        delta=vec2(abs(p.x-131.4)-2.6,p.y-segment*4.)*1.7;
      }
      gain*=1.-.62*(1.-power)*(1.-smoothstep(.3,4.,length(delta)));
    }
    diffuseColor.rgb*=vec3(1.,.98,.945)*gain;
    `);
}
