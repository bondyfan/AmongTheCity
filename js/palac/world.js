import * as THREE from 'three';
import { makePanel,el } from '../panel.js';
import { traceModels } from '../interior-ray.js';
import { Batch } from './batch.js';
import { Fittings } from './fittings.js';
import { Fragments } from './fragments.js';
import { exterior } from './facade.js';
import { deck,hall } from './gallery.js';
import { shop } from './shops.js';
import { dressNearby } from './fashion/stock.js';
import { units } from './units.js';
import { Visitors } from './visitors.js';
import { Salon } from './coco/service.js';
import { Solids,stops,place,garage } from './physics.js';
import { driveY,garageView,approachContact } from './garage-plan.js';
import { ramp,moveArms } from './garage-ramp.js';
import { BASE,C,S,H,local,worldAt,inside,ring,flights,along,rise,levelName,dining } from './plan.js';

const bb={minX:758,maxX:966,minZ:-720,maxZ:-475};
const distance=(x,z)=>Math.max(0,bb.minX-x,x-bb.maxX,bb.minZ-z,z-bb.maxZ);
const zone=t=>t.u<80?0:t.v<55?1:t.v<120?2:3;

// Exterior, continuous floors, then one section of shopfronts per update.
// A cold arrival inside gets its own section immediately.
export function streamPalac(sim,focus) {
  const d=distance(focus.x,focus.z);
  if(d>1800){
    if(sim.palac){sim.palac.dispose();sim.palac=null;}
    return;
  }
  if(!sim.palac) {
    if(!sim.world?.terrain?.ready?.(920,-540))return;
    if(!sim.city.buildings?.some(b=>b.n==='Palác Pardubice'))return;
    sim.palac=new Palac(sim.scene,sim.world);
  }
  sim.palac.stream(focus,d,sim.prefetch);
}

class Palac {
  constructor(scene,world) {
    this.bb={...bb,minZ:-806};
    this.f={_id:'palac-pardubice'};
    this.plan={name:'Palác Pardubice',label:'Nákupní galerie',use:'mall',sH:H,y0:BASE-H,top:BASE+3*H,
      fr:{cx:788.6,cz:-484.3,ux:C,uz:-S,vx:-S,vz:-C},
      floors:[-1,0,1,2].map(n=>({y:BASE+n*H})),ring:ring.map(([u,v])=>{
        const {x,z}=worldAt(u,v);return [x,z];
      })};
    this.solid=new Solids();
    this.visitors=new Visitors(world,this.solid);
    const road=(x,z)=>world.surfaceY(x,z).y;
    this.solid.ramps((x,z)=>world.heightAt(x,z),road);
    this.k=new Batch(scene,this.solid,world);
    this.k.fittings=new Fittings(this.k,world.repairs,new Fragments(),world.modelDamage);
    this.salon=new Salon(this.k);
    this.lights=this.k.lighting.fixtures;
    this.lights.connect(this,world.repairs);
    exterior(this.k);
    deck(this.k,3);
    this.k.flush('Plášť',3);
    ramp(this.k,road);
    this.k.flush('Vjezd z nábřeží');
    this.todo=new Map();
    this.sections=[];
    this.phase=0;
    this.tracePieces=this.solid.tracePieces.bind(this.solid);
  }
  stream({x,z},d,detail) {
    this.detail=detail;
    if(!this.ready&&d<245){
      for(const level of [0,1,2,-1]){
        hall(this.k,level);
        const group=this.k.flush(levelName(level),level);
        this.sections.push({level,group});
        for(const t of units.filter(t=>t.level===level)){
          const id=level*10+zone(t);
          if(!this.todo.has(id))this.todo.set(id,[]);
          this.todo.get(id).push(t);
        }
      }
      // The shared interior material multiplies vertex and instance colours.
      // Supply the missing base attribute and darken just the risers.
      const tread=new THREE.BoxGeometry(),normal=tread.attributes.normal;
      const colors=new Float32Array(3*normal.count);
      for(let j=0;j<normal.count;j++)colors.fill(normal.getY(j)>.9?1:.56,j*3,j*3+3);
      tread.setAttribute('color',new THREE.BufferAttribute(colors,3));
      this.belts=new THREE.InstancedMesh(tread,this.k.materials.hall,flights.filter(f=>!f.stairs).length*160);
      this.belts.frustumCulled=false;
      this.belts.name='Eskalátory';
      this.k.root.add(this.belts);
      this.ready=true;
    }
    if(!this.ready)return;
    const {u,v}=local(x,z);
    if(this.todo.size){
      const id=zone({u,v});
      const next=this.todo.has(id)?id:this.todo.keys().next().value;
      const row=this.todo.get(next);
      for(const t of row)shop(this.k,t,detail);
      this.sections.push({level:row[0].level,group:this.k.flush('Pasáž '+next,row[0].level,true)});
      this.todo.delete(next);
      if(!this.todo.size)this.k.fittings.finish();
      if(!this.todo.size)this.k.lighting.complete();
    }
    const showGarage=this.downstairs||(v>140&&v<255&&u>111&&u<152)||
      flights.some(f=>f.level===-1&&Math.hypot(u-f.u,v-f.v)<35);
    for(const {level,group} of this.sections)group.visible=d<260 && (level>=0||showGarage);
    this.belts.visible=d<145;
    if(d>75&&this.visitors.people.size)this.visitors.unload();
    if(d>75&&this.salon.staff.length)this.salon.dispose();
  }
  covered(x,z) {
    if(!this.ready||distance(x,z))return false;
    const {u,v}=local(x,z);
    return inside(u,v);
  }
  floor(x,z,maxY) {
    if(!this.ready||distance(x,z)>82)return -Infinity;
    return this.solid.floor(x,z,maxY);
  }
  driveY(x,z,y) {
    if(this.ready)return driveY(x,z,y,this.solid.street);
  }
  approachContact(x,z) {return this.ready&&approachContact(x,z);}
  garageView(x,z,y) {return this.ready&&garageView(x,z,y);}
  cameraY(x,z,y,near) {
    const deck=this.driveY(x,z,near)??near;
    return Math.max(deck+.42,Math.min(y,deck+2.24));
  }
  trace(o,d,max) {
    const piece=traceModels([this],o,d,max);
    const lamp=this.lights.trace(o,d,piece?.distance??max);
    return lamp&&(!piece||lamp.distance<piece.distance)?lamp:piece;
  }
  spot(p) {
    if(!p||!this.covered(p.pos.x,p.pos.z)||p.y>=BASE+H*3-.1)return null;
    const {u,v}=local(p.pos.x,p.pos.z),n=Math.round((p.y-BASE)/H);
    const lift=stops.find(l=>l.level===n&&Math.abs(u-l.u)<1.9&&v<l.v-1&&v>l.v-4.1);
    return {n,lift,t:place(u,v,n),u,v};
  }
  hint(p) {
    const s=this.spot(p);
    if(!s)return null;
    const {t,lift,n}=s;
    const name=lift?'Výtah':t?.name??'Palác Pardubice';
    if(t?.id===181&&this.salon.staff.length)return name+'   ·   '+this.salon.hint(p);
    const action=lift?'E · vybrat patro':t&&dining(t)?'E · nakoupit':t?.id==='infostanek-palac-pardubice'?'E · obchody':'';
    return [name,levelName(n),action].filter(Boolean).join('   ·   ');
  }
  food(p) {
    const s=this.spot(p);
    if(!s)return undefined;
    return s.t&&dining(s.t)?{name:s.t.name,type:'restaurant'}:null;
  }
  use(p) {
    const s=this.spot(p);
    if(!s||(!s.lift&&s.t?.id!=='infostanek-palac-pardubice'))return false;
    if(this.panel?.isOpen)return true;
    const lift=s.lift;
    const panel=this.panel=makePanel({title:lift?'Výtah':'Palác Pardubice',narrow:!!lift,
      onClose:()=>{panel.root.remove();this.panel=null;}});
    if(lift) {
      for(const n of lift.levels.slice().reverse()){
        const directions=lift.u===4?['','Palackého','','Element Gyms']:
          lift.v>150?['','','Myšákovo / gastro','Cinema City']:
          lift.u<80?['Parkování','Tesco','DATART / SPARKYS']:
          lift.v>100?['Parkování','H&M / park','Burger King']:
          ['Parkování','Masarykovo náměstí','COCO / Costa','PANORAMA Caffe'];
        const btn=el('button','atc-btn',levelName(n)+'   ·   '+directions[n+1]);
        btn.disabled=n===s.n;
        btn.style.cssText='display:block;width:100%;margin:8px 0';
        btn.onclick=()=>{
          if(this.spot(p)?.lift===lift){
            Object.assign(p.pos,worldAt(lift.u,lift.v-2.65));
            p.y=BASE+n*H;p.vy=0;p.speed=0;p.grounded=true;
            this.downstairs=n===-1;
          }
          panel.close();
        };
        panel.body.appendChild(btn);
      }
    } else {
      for(const t of [...units].sort((a,b)=>a.name.localeCompare(b.name,'cs'))){
        const where=t.id===617?'Vlastní vstup z ulice':t.kind==='play'?'Park':t.u<59?'Prior':t.v<50?'Palackého':t.v<120?'Masarykovo náměstí':'U kina';
        const row=el('div','atc-pn-row');
        row.append(el('strong','pr-main',t.name),el('span','pr-line',levelName(t.level)+' · '+where));
        panel.body.append(row);
      }
    }
    panel.open();
    return true;
  }
  advance(dt,p,night) {
    this.k.street.night.value=night;
    if(!this.ready||!this.belts.visible)return;
    const {u,v}=local(p.pos.x,p.pos.z);
    const ride=p.inCar;
    this.downstairs=ride?garageView(ride.x,ride.z,ride.y):p.y<BASE-2&&garage(u,v);
    moveArms(this,dt,ride);
    this.k.fittings.debris.step(dt);
    if(!this.todo.size)this.visitors.step(dt,this.k.scene,u,v,(p.y-BASE)/H,this.detail);
    if(!this.todo.size)this.salon.step(dt,p);
    dressNearby(this.k,u,v,(p.y-BASE)/H);
    this.k.materials.in.color.setScalar(1-.17*night);
    this.k.lighting.update(night,this.detail);
    this.phase=(this.phase+dt*1.3)%1;
    const mat=new THREE.Matrix4(),col=this.belts.instanceColor?null:new THREE.Color();
    let i=0;
    for(const f of flights){
      if(f.stairs)continue;
      const [t,q]=along(f,u,v);
      const n=40,len=f.len/n;
      for(const dir of [-1,1]){
        for(let j=0;j<n;j++){
          const a=(j+(dir>0?this.phase:1-this.phase))*len,off=dir*f.r/2;
          const x=f.u+f.du*a+off*f.dv,z=f.v+f.dv*a-off*f.du,h=H*f.level+rise(f,a);
          for(const trim of [false,true]){
            const l=trim?.038:len+.01;
            const w=f.r-.15;
            mat.set(f.du*l,0,f.dv*w,0, 0,trim?.02:.23,0,0, -f.dv*l,0,f.du*w,0, 0,0,0,1);
            mat.setPosition(x-(trim?f.du*len*.44:0),h-(trim?0:.119),-z+(trim?f.dv*len*.44:0));
            this.belts.setMatrixAt(i,mat);
            if(col)this.belts.setColorAt(i,col.setHex(trim?0xeabc4a:0x535f68));
            i++;
          }
        }
      }
      if(p.grounded&&!p.inCar&&!p.ragdoll&&t>0&&t<f.len&&Math.abs(q)<f.r&&
        Math.abs(p.y-BASE-H*f.level-rise(f,t))<.38){
        const step=Math.sign(q)*len*dt*1.3;
        Object.assign(p.pos,worldAt(u+f.du*step,v+f.dv*step));
      }
    }
    this.belts.count=i;this.belts.instanceMatrix.needsUpdate=true;
    if(col)this.belts.instanceColor.needsUpdate=true;
  }
  dispose(){this.panel?.close();this.salon.dispose();this.visitors.dispose();this.k.fittings.dispose();this.k.dispose();}
}
