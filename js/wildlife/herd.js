import * as T from 'three';
import { worldT } from '../worldclock.js';
import { sfxAt } from '../audio.js';
import { ANIMALS, animalHead, makeAnimal, poseAnimal, disposeAnimal } from './models.js';
import { clearGround, territory, crossing, TILE } from './habitat.js';
import { contact, strikeVehicle } from './road.js';

const health={roe:54,stag:92,boar:86,hare:12,rabbit:10,bear:148,wolf:62};
const sprint={roe:9.2,stag:10.4,boar:7,hare:8.7,rabbit:6.4,bear:7.8,wolf:10};
const cap=18, radius=238, smallShadows=6;
const crossingChance=.19;
const head=new T.Vector3();
const towards=(dx,dz)=>Math.atan2(-dx,-dz);
const bound=(n,m)=>Math.max(-m,Math.min(m,n));
const turn=(h,target,limit)=>h+bound(Math.atan2(Math.sin(target-h),Math.cos(target-h)),limit);

function shadowBatch(scene) {
  const data=new Uint8Array(32*32*4).fill(255);
  for(let i=0;i<32*32;i++) {
    const d=Math.hypot((i%32)-15.5,(i>>5)-15.5)/16;
    data[4*i+3]=Math.round(147*Math.max(0,1-d*d)**2);
  }
  const map=new T.DataTexture(data,32,32);
  map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  const mesh=new T.InstancedMesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({map,color:0x15120c,transparent:true,depthWrite:false}),cap+6+smallShadows);
  mesh.count=0;
  mesh.frustumCulled=false;
  scene.add(mesh);
  return mesh;
}
const shade=new T.Object3D();

// The wildlife clock is shared for grazing and walking. Nearby stimuli can
// change an animal's path. Only the shooter decides a hit, by territory id.
export class Wildlife {
  constructor(scene,world,options={}) {
    this.world=world;
    this.scene=scene;
    this.options=options;
    this.live=new Map();
    this.removed=new Map();
    this.lastCars=new WeakMap();
    this.shadows=shadowBatch(scene);
    this.scan=0;
    this.odometer=0;
    this.time=worldT();
  }
  name(species) { return ANIMALS[species].name; }
  add(row) {
    if(this.live.has(row.id) || this.removed.has(row.id) || this.live.size>=cap+6) return;
    const root=makeAnimal(row.species);
    const a={...row,root,base:row.y,px:row.x,pz:row.z,homeX:row.x,homeZ:row.z,
      hp:health[row.species],speed:row.speed||0,run:0,walked:0,phase:row.heading,
      jump:0,fall:0,dead:false,desired:row.heading};
    this.live.set(row.id,a);
    root.scale.setScalar(a.scale);
    root.position.set(a.x,a.y,a.z);
    root.rotation.y=a.heading;
    this.scene.add(root);
    return a;
  }
  remove(a) {
    if(this.live.get(a.id)!==a) return;
    a.root.removeFromParent();
    disposeAnimal(a.root);
    this.live.delete(a.id);
  }
  // Only the local hunter can claim a settled body. A territory must not
  // spawn its replacement while that same animal is travelling in a car.
  claim(a) {
    if(!a?.dead || !a.rest || a.remoteKill || this.live.get(a.id)!==a) return false;
    this.live.delete(a.id);
    this.removed.set(a.id,Infinity);
    return true;
  }
  release(a) {
    this.removed.set(a.id,this.time+210);
    a.root.removeFromParent();
    disposeAnimal(a.root);
  }
  scanForest(p) {
    for(const [id,until] of this.removed) if(this.time>=until) this.removed.delete(id);
    const i=Math.floor(p.x/TILE),j=Math.floor(p.z/TILE);
    // Inspect from the centre out, so the first frame populates nearby woods.
    for(let r=0;r<=3;r++) for(let x=i-r;x<=i+r;x++) for(let z=j-r;z<=j+r;z++){
      if(this.live.size>=cap) return;
      if(Math.max(Math.abs(x-i),Math.abs(z-j))!==r) continue;
      for(const row of territory(this.world,x,z)) {
        const d=Math.hypot(p.x-row.x,p.z-row.z);
        if(d>radius || d<12 || this.live.has(row.id) || this.removed.has(row.id)) continue;
        this.add(row);
      }
    }
  }
  scare(x,z,r) {
    for (const a of this.live.values()) {
      if(a.dead || a.distance || Math.hypot(a.x-x,a.z-z)>r) continue;
      a.desired=towards(a.x-x,a.z-z)+.27*Math.sin(a.phase);
      a.run=Math.max(a.run,3.8+.6*Math.sin(a.homeX));
    }
  }
  trace(o,d,max) {
    let best;
    for(const a of this.live.values()) {
      if(a.dead || !a.root.visible) continue;
      const dx=a.x-o.x,dy=a.y-o.y,dz=a.z-o.z;
      const along=dx*d.x+dy*d.y+dz*d.z;
      if(along< -3 || along>max+3 || dx*dx+dy*dy+dz*dz-along*along>10) continue;
      const def=ANIMALS[a.species], k=a.scale, c=Math.cos(a.heading),s=Math.sin(a.heading);
      const h=def.shoulder*k;
      const offer=(x,y,z,rx,ry,rz,part)=>{
        const u=(x*c-z*s)/rx,v=y/ry,w=(x*s+z*c)/rz;
        const i=(d.x*c-d.z*s)/rx,j=d.y/ry,l=(d.x*s+d.z*c)/rz;
        const A=i*i+j*j+l*l, B=u*i+v*j+w*l, C=u*u+v*v+w*w-1;
        const delta=B*B-A*C;
        if(delta<0 || (B<0 && C>0)) return;
        const t=Math.max(0,(B-Math.sqrt(delta))/A);
        if(t<=max) { max=t; best={object:a,distance:t,part}; }
      };
      const pad=Math.min(.085,Math.max(0,along)*.00055);
      offer(dx,dy+h*.73,dz,def.width*k*.54+pad,h*.31+pad,h*.65+pad,'torso');
      animalHead(a.root,head);
      const r=def.head.radius*k+pad;
      offer(head.x-o.x,head.y-o.y,head.z-o.z,r,r,r*1.35,'head');
      offer((head.x-o.x+dx)*.5,(head.y-o.y+dy+h*.75)*.5,(head.z-o.z+dz)*.5,
        r,h*.34+pad,r*1.25,'neck');
    }
    return best;
  }
  hit(a,d,damage,part) {
    if(a.dead) return;
    a.hp=Math.max(0,a.hp-damage*(part==='head' ? 2 : 1));
    this.scare(a.x-d.x,a.z-d.z,54);
    const v=a.speed;
    const impulse={vx:d.x*1.4-Math.sin(a.heading)*v*.72,vz:d.z*1.4-Math.cos(a.heading)*v*.72,vy:.53,spin:1};
    if(!a.hp) {
      a.hunted=true;
      this.down(a,impulse);
    }
    return this.packet(a,impulse);
  }
  packet(a,{vx,vy,vz,spin}) {
    const {id,species,x,y,z,heading,scale,hp}=a;
    return {id,species,x,y,z,heading,scale,hp,vx,vy,vz,spin};
  }
  down(a,impulse) {
    Object.assign(a,{...impulse,dead:true,hp:0,age:0,speed:0,distance:0,jump:0});
    this.removed.set(a.id,this.time+210);
  }
  remote(row) {
    if(!row || !Object.hasOwn(ANIMALS,row.species) || typeof row.id!=='string' ||
       !/^(?:w-?\d{1,6},-?\d{1,6}\/[0-2]|c\d{1,16})$/.test(row.id) ||
       ![row.x,row.y,row.z,row.heading,row.scale].every(Number.isFinite) ||
       Math.abs(row.y)>4000 || Math.abs(row.heading)>1000 || row.scale<.8 || row.scale>1.2) return;
    if(row.distance!=null) {
      if(!Number.isFinite(row.distance) || !Number.isFinite(row.speed) ||
         row.distance<12 || row.distance>19 || row.speed<5 || row.speed>11) return;
      const {id,species,x,y,z,heading,scale,distance,speed}=row;
      if(!id.startsWith('c') || !this.world.terrain.ready(x,z)) return;
      this.add({id,species,x,y,z,heading,scale,distance,speed});
      return;
    }
    const a=this.live.get(row.id);
    if(!a || a.dead || a.species!==row.species || !Number.isFinite(row.hp) || row.hp<0 || row.hp>=a.hp ||
        ![row.vx,row.vy,row.vz,row.spin].every(v=>Number.isFinite(v) && Math.abs(v)<=95) ||
        Math.hypot(a.x-row.x,a.z-row.z)>85 || Math.abs(a.y-row.y)>20) return;
    a.hp=row.hp;
    if(!a.hp) {
      const {x,y,z,heading,vx,vy,vz,spin}=row;
      Object.assign(a,{x,y,z,heading,remoteKill:true});
      this.down(a,{vx,vy,vz,spin});
    }
  }
  tryCrossing(c,dt) {
    if(!c || !(c.speed>6)) return;
    this.odometer+=dt*c.speed;
    if(this.odometer<44) return;
    this.odometer=0;
    const roll=Math.random();
    if(roll>crossingChance || this.live.size>=cap+3) return;
    const row=crossing(this.world,c,Math.random);
    if(!row) return;
    // Reuse the roll and keep the usual gap even when a roe stays in the woods.
    // Otherwise other animals would get extra chances to cross in its place.
    if(row.species!=='roe' || roll<=crossingChance*.85) {
      row.id='c'+Math.floor(this.time*1000);
      row.y=this.world.surfaceY(row.x,row.z,c.y).y;
      if(!this.add(row)) return;
      this.options.send?.(row);
    }
    this.odometer=-145;
  }
  walk(a,dt,p,driver) {
    const dist=Math.hypot(a.x-p.x,a.z-p.z);
    const moving=a.distance>0;
    if(!moving && a.run<=0 && dist<(driver ? 15 : 10)) this.scare(p.x,p.z,17);
    const t=this.time+a.homeZ;
    const home=Math.hypot(a.homeX-a.x,a.homeZ-a.z);
    a.run=Math.max(0,a.run-dt);
    if(!moving && !a.run && t>=(a.change ?? -Infinity)) {
      a.change=t+3;
      a.desired=home>11 ? towards(a.homeX-a.x,a.homeZ-a.z) : Math.sin(t*.15+a.homeX)*Math.PI;
    }
    const target=a.run ? sprint[a.species] : home>11 || Math.sin(t*.73)>.14 ? 1.08 : 0;
    if(!moving) {
      a.heading=turn(a.heading,a.desired,dt*(a.run ? 7 : 1.8));
      a.speed+=bound(target-a.speed,dt*(a.run ? 10 : 3.8));
    }
    if(!a.speed) return;
    const d=a.speed*dt,dx=-Math.sin(a.heading),dz=-Math.cos(a.heading);
    const x=a.x+dx*d,z=a.z+dz*d;
    const s=this.world.surfaceY(x,z,a.base);
    if(Math.abs(s.y-a.base)>1 || !clearGround(this.world,x,z,s.y,ANIMALS[a.species].width*.5*a.scale)) {
      a.distance=0;
      a.jump=0;
      a.y=a.base;
      a.change=t+1.6;
      a.desired=a.heading+2.03;
      a.speed=0;
      return;
    }
    a.x=x; a.z=z; a.base=s.y;
    a.walked+=d;
    if(moving && a.walked>=a.distance*2) {
      a.distance=0; a.homeX=x; a.homeZ=z;
      a.run=1.6; a.desired=a.heading;
    }
    a.jump=a.distance ? Math.max(0,1-((a.walked-a.distance)/3.45)**2) : 0;
    a.y=s.y+a.jump*(a.species==='roe' || a.species==='stag' ? .62 : .19);
    a.phase+=d*2*Math.PI/(ANIMALS[a.species].stride*(a.speed>3 ? 1.35 : .64));
  }
  settle(a,dt) {
    a.age+=dt;
    if(a.rest) return;
    a.fall=Math.min(1,a.age/.57);
    const x=a.x+a.vx*dt,z=a.z+a.vz*dt;
    const y=this.world.surfaceY(x,z,a.base).y;
    if(Math.abs(y-a.base)<1.5 && clearGround(this.world,x,z,y,.15)) {
      a.x=x; a.z=z; a.base=y;
    } else { a.vx*=-.23; a.vz*=-.23; }
    a.vy-=9.81*dt;
    a.y+=a.vy*dt;
    a.heading+=a.spin*dt;
    if(a.y<=a.base) {
      if(!a.landed) sfxAt('body_fall',.5,a.x,a.z,48,.08,1.04/a.scale);
      a.landed=true;
      a.y=a.base;
      a.vy=a.vy< -2.5 ? -a.vy*.19 : 0;
      const k=Math.exp(-dt*6.6);
      a.vx*=k; a.vz*=k; a.spin*=k;
      a.rest=a.fall===1 && !a.vy && Math.abs(a.vx)+Math.abs(a.vz)<.035;
    }
  }
  impact(a,car,driver) {
    const h=contact(a,car,this.lastCars.get(car));
    if(!h) return false;
    const impulse=strikeVehicle(a,car,h);
    this.down(a,impulse);
    this.options.crash?.(car,impulse,car===driver,ANIMALS[a.species].name);
    this.options.send?.(this.packet(a,impulse));
    this.scare(a.x,a.z,38);
    return true;
  }
  update(dt,p,driver,cars) {
    this.time=worldT();
    if((this.scan-=dt)<=0){ this.scan=1.7; this.scanForest(p); }
    this.tryCrossing(driver,dt);
    let count=0;
    for(const a of this.live.values()) {
      const dist=Math.hypot(a.x-p.x,a.z-p.z);
      // Allow the hunter to walk up from rifle range, including a detour.
      if(dist>radius+46 || a.age>(a.hunted ? 150 : 38)){this.remove(a);continue;}
      a.px=a.x; a.pz=a.z;
      if(a.dead) this.settle(a,dt);
      else {
        this.walk(a,dt,p,driver);
        if(driver && dist<18) this.impact(a,driver,driver);
        if(!a.dead && dist<96) for(const c of cars) if(c!==driver && this.impact(a,c,driver)) break;
      }
      const root=a.root;
      root.position.set(a.x,a.y,a.z);
      root.rotation.y=a.heading;
      if(!a.rest || !a.frozen) {
        poseAnimal(root,{phase:a.phase,speed:a.speed,jump:a.jump,fall:a.fall,time:this.time+a.homeX});
        a.frozen=a.rest;
      }
      const width=ANIMALS[a.species].width*a.scale, len=ANIMALS[a.species].length*a.scale;
      shade.position.set(a.x,a.base+.028,a.z);
      shade.rotation.y=a.heading;
      const k=1/(1+Math.max(0,a.y-a.base));
      shade.scale.set((width*2.7+a.fall*.5)*k,1,len*1.46*k);
      shade.updateMatrix();
      this.shadows.setMatrixAt(count++,shade.matrix);
    }
    this.herdShadows=this.shadows.count=count;
    if(!count) return;
    this.shadows.instanceMatrix.needsUpdate=true;
    const remember=c=>{
      const old=this.lastCars.get(c) ?? {};
      old.x=c.x; old.z=c.z;
      this.lastCars.set(c,old);
    };
    if(driver) remember(driver);
    for(const c of cars) remember(c);
  }
}
