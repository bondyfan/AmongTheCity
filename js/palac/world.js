import * as THREE from 'three';
import { makePanel,el } from '../panel.js';
import { traceModels } from '../interior-ray.js';
import { Batch } from './batch.js';
import { exterior } from './facade.js';
import { deck,hall } from './gallery.js';
import { shop } from './shops.js';
import { units } from './units.js';
import { Visitors } from './visitors.js';
import { Solids,stops,place,garage } from './physics.js';
import { BASE,C,S,H,local,worldAt,inside,ring,flights,along,levelName,dining } from './plan.js';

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
    this.bb=bb;
    this.f={_id:'palac-pardubice'};
    this.plan={name:'Palác Pardubice',label:'Nákupní galerie',use:'mall',sH:H,y0:BASE-H,top:BASE+3*H,
      fr:{cx:788.6,cz:-484.3,ux:C,uz:-S,vx:-S,vz:-C},
      floors:[-1,0,1,2].map(n=>({y:BASE+n*H})),ring:ring.map(([u,v])=>{
        const {x,z}=worldAt(u,v);return [x,z];
      })};
    this.visitors=new Visitors();
    this.solid=new Solids();
    this.solid.ramps((x,z)=>world.heightAt(x,z));
    this.k=new Batch(scene,this.solid);
    exterior(this.k);
    deck(this.k,3);
    this.k.flush('Plášť');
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
        const group=this.k.flush(levelName(level));
        this.sections.push({level,group});
        for(const t of units.filter(t=>t.level===level)){
          const id=level*10+zone(t);
          if(!this.todo.has(id))this.todo.set(id,[]);
          this.todo.get(id).push(t);
        }
      }
      this.belts=new THREE.InstancedMesh(new THREE.BoxGeometry(),this.k.materials.in,flights.filter(f=>!f.stairs).length*160);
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
      this.sections.push({level:row[0].level,group:this.k.flush('Pasáž '+next)});
      this.todo.delete(next);
    }
    for(const {level,group} of this.sections)group.visible=d<260 && (level>=0||this.downstairs);
    this.belts.visible=d<145;
    if(d>75&&this.visitors.people.size)this.visitors.dispose();
  }
  covered(x,z) {
    if(!this.ready||distance(x,z))return false;
    const {u,v}=local(x,z);
    return inside(u,v);
  }
  floor(x,z,maxY) {
    if(!this.ready||distance(x,z)>6)return -Infinity;
    return this.solid.floor(x,z,maxY);
  }
  trace(o,d,max) {return traceModels([this],o,d,max);}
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
        const btn=el('button','atc-btn',levelName(n)+'   ·   '+(lift.u===4?(n?'Element Gyms':'Palackého'):
          ['Parkování','Tesco','Obchody a gastro','Cinema City'][n+1]));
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
    if(!this.ready||!this.belts.visible)return;
    const {u,v}=local(p.pos.x,p.pos.z);
    this.downstairs=p.y<BASE-2&&garage(u,v);
    this.visitors.step(dt,this.k.scene,u,v,(p.y-BASE)/H,this.detail);
    this.k.materials.in.color.setScalar(1-.17*night);
    this.phase=(this.phase+dt*1.04)%1;
    const mat=new THREE.Matrix4(),col=this.belts.instanceColor?null:new THREE.Color();
    let i=0;
    for(const f of flights){
      if(f.stairs)continue;
      const [t,q]=along(f,u,v);
      const n=40,len=f.len/n;
      for(const dir of [-1,1]){
        for(let j=0;j<n;j++){
          const a=(j+(dir>0?this.phase:1-this.phase))/n,off=dir*f.r/2;
          const x=f.u+f.du*a*f.len+off*f.dv,z=f.v+f.dv*a*f.len+off*f.du;
          for(const trim of [false,true]){
            const l=trim?.038:len+.01;
            mat.makeScale(f.du?l:f.r-.16,trim?.02:.23,f.dv?l:f.r-.16);
            mat.setPosition(x-(trim?f.du*len*.44:0),H*(f.level+a)-(trim?0:.119),-z+(trim?f.dv*len*.44:0));
            this.belts.setMatrixAt(i,mat);
            if(col)this.belts.setColorAt(i,col.setHex(trim?0xeabc4a:0x535f68));
            i++;
          }
        }
      }
      if(p.grounded&&!p.inCar&&!p.ragdoll&&t>0&&t<f.len&&Math.abs(q)<f.r&&
        Math.abs(p.y-BASE-H*(f.level+t/f.len))<.38){
        const step=Math.sign(q)*len*dt*1.04;
        Object.assign(p.pos,worldAt(u+f.du*step,v+f.dv*step));
      }
    }
    this.belts.count=i;this.belts.instanceMatrix.needsUpdate=true;
    if(col)this.belts.instanceColor.needsUpdate=true;
  }
  dispose(){this.panel?.close();this.visitors.dispose();this.k.dispose();}
}
