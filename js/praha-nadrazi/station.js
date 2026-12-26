import * as THREE from 'three';
import { stationKit } from '../stationkit.js';
import { tod } from '../worldclock.js';
import { X,Z,C,S,PARK,STREET,local,point,floor,drums,doors,planters } from './plan.js';
import { labels } from './signs.js';
import { glazing } from './glass.js';
import { clocks } from './fanta.js';

function pointers(group) {
  const geo=new THREE.BoxGeometry(1,1,1);
  const mesh=new THREE.InstancedMesh(geo,new THREE.MeshBasicMaterial({color:0x302a22}),4);
  const tmp=new THREE.Object3D();
  group.add(mesh);
  let minute=-1;
  return ()=>{
    const m=Math.floor(tod()*1440);
    if(minute===m)return;
    minute=m;
    let i=0;
    for(const x of clocks) for(const [period,length,width] of [[720,.87,.115],[60,1.24,.083]]) {
      const t=m*2*Math.PI/period;
      tmp.rotation.z=-t;
      tmp.position.set(x+Math.sin(t)*length*.42,25.95+Math.cos(t)*length*.42,-7.707);
      tmp.scale.set(width,length*1.16,.045);
      tmp.updateMatrix();mesh.setMatrixAt(i++,tmp.matrix);
    }
    mesh.instanceMatrix.needsUpdate=true;
  };
}

function fittings(k){
  // The mapped benches, lamps, bins and paths are still owned by the park.
  // Furnish the restaurant frontage and the boarding kerb at Wilsonova.
  for(const x of [-60.58,-53.6])k.box(x,.8,96,.06,1.12,3.54,'steel');
  for(const y of [.37,1.26])k.box(-57.09,y,97.75,7.04,.086,.08,'steel');
  for(let i=0;i<=6;i++)k.box(-60.57+i*1.16,.83,97.75,.048,.9,.08,'steel');
  k.box(-57.09,2.77,94.25,7.9,.12,2.13,'steel');
  k.box(-57.09,2.68,95.26,7.8,.04,.05,'lamp');
  for(const x of drums){
    for(let i=0;i<46;i++){
      const a=i*.302+.151,h=.41+i*.15;
      const X=x+2.7*Math.cos(a),Z=100.3+2.7*Math.sin(a);
      k.box(X,h+.93,Z,.057,.06,.837,'steel',{y:-a,x:-.182});
      if(i%2===0)k.box(X,h+.45,Z,.046,.98,.046,'steel');
    }
  }
  for(let i=0;i<4;i++){
    const x=-59.72+1.75*i;
    k.box(x,1.01,96,.86,.06,.86,'wood');
    k.box(x,.62,96,.09,.78,.09,'steel');
    for(const d of [-1,1]){
      const z=96+d*.83;
      k.box(x,.68,z,.49,.06,.46,'wood');
      k.box(x,.91,z+d*.22,.49,.41,.062,'wood');
      for(const side of [-.18,.18])k.box(x+side,.46,z,.045,.45,.36,'dark');
    }
  }
  for(const u of doors){
    for(let i=-1;i<=1;i++)k.box(u+i*2.7,4.27,90.34,2.1,.07,.45,'lamp');
    for(const d of [-1,1])k.box(u+d*1.72,.249,93.39,2.69,.019,.75,'dark');
  }
  for(let i=-16;i<=16;i++) {
    const x=6.15+i*1.88;
    if(Math.abs(i)>1)k.box(x,7.72,-5.24,.096,1.04,.096,'dark');
    if(i%2===0)k.box(x,7.325,-5.24,.18,.18,.18,'steel');
  }
  for(let i=-10;i<=10;i++)k.box(6.15+i*1.16,12.55,-6.57,.045,.06,3.8,'steel');
  for(const z of [-45.5,-78.5,-111.5])for(let i=0;i<20;i++){
    const x=-108.1+11.4*i;
    k.box(x,13.43,z,4.42,.09,.25,'lamp');
  }
}

function detail(parent){
  const group=new THREE.Group(),k=stationKit(group);
  group.name='Praha hl. n. • zábradlí, madla a nosníky';
  for(const x of doors){
    for(let i=0;i<20;i++){
      k.box(x-3.5+i*.366,2.68,93.58,.04,.055,1.03,'steel');
    }
    for(const d of [-1,1])for(const a of [-1,1]){
      const u=x+d*1.72+a*1.39;
      k.box(u,1.47,93.43,.04,.94,.04,'steel');
      for(const y of [1.01,1.93])k.box(u,y,93.35,.04,.04,.16,'steel');
    }
  }
  for(const v of [-62,-95]){
    for(let i=0;i<=20;i++){
      const u=-113.8+11.4*i;
      for(const sign of [-1,1]){
        k.box(u,15.4,v+sign*14.77,.16,5.08,.16,'steel',{x:-sign*.74});
        k.box(u,14.18,v+sign*14,.16,.12,5,'steel');
      }
    }
    for(let i=-4;i<=4;i++)k.box(.2,25.04-.044*i*i,v+i*1.36,228,.077,.075,'steel');
  }
  k.finish();
  // A single, deterministic mesh for the three beds. At distance only
  // the low planted volumes in the main station batch remain.
  const pos=[],rgb=[];
  let seed=127;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const leaf=new THREE.Color();
  for(const [x,v,w] of planters)for(let i=0;i<860;i++){
    const dx=(rand()-.5)*(w-1),z=v+(rand()-.5)*2.12;
    const u=x+dx,t=rand()*Math.PI*2,a=.11*Math.cos(t),b=.11*Math.sin(t);
    const h=.77+rand()*.28+.08*Math.sin(dx*4+z);
    pos.push(u-a,.619,z-b,u+b*.92,h,z-a*.92,u+a,.619,z+b);
    leaf.setHSL(.18+rand()*.063,.34+rand()*.23,.29+rand()*.22);
    for(const l of [.49,1,.59])rgb.push(leaf.r*l,leaf.g*l,leaf.b*l);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  geo.computeVertexNormals();
  group.add(new THREE.Mesh(geo,new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide})));
  parent.add(group);
  return group;
}

export const ultra=s=>(s?.preset === 'custom' ? s.customBase : s?.preset) === 'ultra';

// The masonry and frames are regular worker-built landmarks. Only these
// transparent parts, one sign atlas and grouped props live with the session.
export class PragueStation {
  constructor(scene,world){
    this.scene=scene;this.world=world;
  }
  near(x,z){return Math.abs(x-X)<215 && Math.abs(z-Z)<215;}
  floor(x,z,limit=Infinity){
    const y=floor(...local(x,z),limit);
    return y!==null && y<=limit+.02 ? y:null;
  }
  contain(pos,y,r){
    if(!(Math.abs(y-STREET)<.8))return false;
    const [u,v]=local(pos.x,pos.z);
    if(v<81.25||v>98)return false;
    for(const x of drums){
      const gap=1.2-r;
      if(Math.abs(u-x)>1.65||Math.abs(u-x)<=gap)continue;
      [pos.x,pos.z]=point(x+Math.sign(u-x)*gap,v);
      return true;
    }
    return false;
  }
  inside(x,z,y){
    const [u,v]=local(x,z);
    return u>-61.8&&u<74.55&&v>88.1&&v<93.2&&y<207.35 ||
      Math.abs(u-6.15)<1.76&&v>-35.7&&v< -8.6&&y<215.7;
  }
  lid(x,z){
    const [u,v]=local(x,z);
    if(u< -114||u>114.3)return null;
    if(u> -61.8&&u<74.55&&v>88&&v<94.15)return 207.28;
    if(v>94&&v<98&&drums.some(t=>Math.abs(u-t)<1.38))return 209.88;
    if(Math.abs(u-6.15)<11.72&&v>=-35.7&&v<=-4.65)return 215.5;
    if(v< -35.7&&v>=-114.2)return v> -45.5?216.5:217;
    return null;
  }
  update(x,z,night,settings){
    const d=Math.max(Math.abs(x-X),Math.abs(z-Z));
    if(d>420){
      if(this.root)this.root.visible=false;
      return;
    }
    if(!this.root){
      if(!this.world.terrain?.ready(X,Z))return;
      const root=this.root=new THREE.Group();
      root.position.set(X,PARK,Z);root.rotation.y=-Math.atan2(S,C);
      root.name='Praha hlavní nádraží • sklo a značení';
      this.scene.add(root);
      root.add(glazing());
      this.props=new THREE.Group();root.add(this.props);
      this.kit=stationKit(this.props);
      labels(this.kit);fittings(this.kit);
      this.kit.finish();
      this.clock=pointers(this.props);
    }
    this.root.visible=true;
    this.props.visible=d<260;
    if(this.props.visible){
      this.clock();
      if(this.night===undefined||Math.abs(this.night-night)>.02){
        this.night=night;
        this.kit.night(night);
      }
    }
    const show=ultra(settings)&&d<176;
    if(show && !this.extra)this.extra=detail(this.root);
    if(this.extra)this.extra.visible=show;
  }
}
