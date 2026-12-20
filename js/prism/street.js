import * as THREE from 'three';
import { PLAYER_SCALE } from '../config.js';
import { makeCitizen } from '../citizen.js';
import { pickOutfit } from '../wardrobe.js';
import { rng } from '../jobgen.js';
import { region, regionId } from '../regions.js';
import { worldT } from '../worldclock.js';
import { segment, trace } from '../foot-trace.js';
import { drawMark, MARK_COLOR } from '../mapmarks.js';
import { makePanel, el } from '../panel.js';
import { PRICE, kc } from '../prices.js';
import { charge } from '../playrules.js';
import { RouteIndex, pose } from './routes.js';
import { Pocket, DURATION } from './inventory.js';
import { Vision } from './vision.js';

function pinMaterial() {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=96;
  drawMark(canvas.getContext('2d'),'prism',48,48,36);
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({map,toneMapped:false,depthWrite:false});
}

export class StreetTraders {
  constructor({scene, world, player, wallet, input, allowed, hint, cars}) {
    Object.assign(this,{scene,world,player,wallet,allowed,hint,cars});
    this.pocket=new Pocket(wallet);
    this.vision=new Vision(this.pocket);
    this.actors=new Map();
    this.marks=[];
    this.panel=makePanel({title:'Pouliční dealer',narrow:true,onClose:()=>{this.offer=null;}});
    input.onKey('Digit9',()=>this.vision.toggle());
    input.onKey('Digit0',()=>this.vision.end());
    if(['cz','be-liege','mahe'].includes(regionId())) this.load();
  }
  async load() {
    try {
      // CZ keeps shared assets in data/ and map-specific JSON beside its manifest.
      const pack=region();
      const r=await fetch((pack.map??pack.data)+'prism.json');
      if(!r.ok) throw Error(String(r.status));
      this.index=new RouteIndex(await r.json());
    } catch(e) { console.warn('Street routes unavailable',e); }
  }
  close() {
    this.panel.close();
    this.vision.end();
  }
  clear() {
    this.close();
    for(const a of this.actors.values()) this.remove(a);
    this.pin?.map.dispose(); this.pin?.dispose(); this.pin=null;
    this.marks.length=0;
    this.near=null;
  }
  remove(a) {
    this.scene.remove(a.body.group);
    a.body.dispose();
    this.actors.delete(a.route.id);
  }
  canReach(a,limit) {
    if(!a || !this.allowed()) return false;
    const p=this.player, y=a.body.group.position.y;
    if(Math.abs(y-p.y)>1.3 || Math.hypot(a.x-p.pos.x,a.z-p.pos.z)>limit) return false;
    const from={x:p.pos.x,y:p.y+1,z:p.pos.z};
    const {dir,length}=segment(from,{x:a.x,y:y+1,z:a.z});
    return !trace(this.world,from,dir,length,this.cars());
  }
  step(dt) {
    if(!this.index) return;
    const {x,z}=this.player.pos;
    const time=this.time=worldT();
    this.near=null;
    this.marks.length=0;
    let closest=Infinity;
    this.index.visit(x,z,245,245,route=>{
      const mark=pose(route,time,route.mark??={});
      const d=Math.hypot(x-mark.x,z-mark.z);
      if(d>245) return;
      this.marks.push(mark);
      let a=this.actors.get(route.id);
      if(!a && d<=190) {
        const archetype=route.seed&1?'m30':'f30';
        const body=makeCitizen({seed:route.seed,archetype,outfit:pickOutfit(archetype,rng(route.seed))});
        body.group.scale.setScalar(PLAYER_SCALE);
        const pin=new THREE.Sprite(this.pin??=pinMaterial());
        pin.position.y=(body.headTop??1.8)+.43;
        body.group.add(pin);
        this.scene.add(body.group);
        a={route,body,pin,heading:mark.heading};
        this.actors.set(route.id,a);
      }
      if(!a) return;
      a.time=time;
      a.x=mark.x; a.z=mark.z;
      const group=a.body.group;
      const delta=mark.heading-a.heading;
      a.heading+=Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-dt*10));
      group.rotation.y=a.heading;
      group.position.set(a.x,this.world.surfaceY(a.x,a.z).y,a.z);
      a.body.walk(mark.stride,mark.speed/1.4,0,mark.speed);
      a.pin.visible=d<48;
      a.pin.scale.setScalar(.38+d*.018);
      if(d<closest && d<=3.3 && this.canReach(a,3.3)) {this.near=a;closest=d;}
    });
    for(const a of this.actors.values()) if(a.time!==time) this.remove(a);
    if(this.offer && !this.canReach(this.offer,8)) this.panel.close();
  }
  // World map queries the same schedule beyond the body radius. Skip the
  // country overview entirely and thin dense city clusters by screen cell.
  drawMap(g,cx,cz,W,H,k,dpr,font) {
    if(!this.index || k<.045*dpr) return;
    const occupied=new Set(), size=15*dpr;
    const m={}, time=this.time??worldT();
    g.save();
    this.index.visit(cx,cz,W/(2*k),H/(2*k),route=>{
      pose(route,time,m);
      const x=W/2+(m.x-cx)*k, y=H/2+(m.z-cz)*k;
      if(x<0 || y<0 || x>W || y>H) return;
      const tile=Math.floor(x/size)*10000+Math.floor(y/size);
      if(occupied.has(tile)) return;
      occupied.add(tile);
      drawMark(g,m.kind,x,y,7*dpr);
      if(k<.34*dpr) return;
      g.font=font; g.textAlign='left'; g.textBaseline='middle';
      g.strokeStyle='#160c23'; g.lineWidth=3*dpr;
      g.strokeText('Dealer · LSD',x+11*dpr,y);
      g.fillStyle=MARK_COLOR.prism;
      g.fillText('Dealer · LSD',x+11*dpr,y);
    });
    g.restore();
  }
  talk() {
    if(!this.canReach(this.near,3.3)) return false;
    const who=this.offer=this.near;
    const {panel,pocket,wallet}=this;
    const price=charge(PRICE.lsd);
    const buy=pocket.offer();
    panel.sub.textContent=kc(wallet.money());
    const art=el('div','','✧');
    art.style.cssText='font:44px/1.3 system-ui;text-align:center;border-radius:12px;color:#ffe8fc;background:radial-gradient(ellipse at 70% 150%,#247880,transparent 58%),linear-gradient(115deg,#51205d,#221634 45%,#2f2456)';
    const title=el('h3','','LSD  ·  '+(price?kc(price):'Zdarma'));
    title.style.marginTop='12px';
    const note=el('p','atc-pn-note','Dočasné vidiny ve hře na '+DURATION+' s. Použití najdeš v tašce pod I.');
    const actions=el('div','atc-pn-actions');
    const btn=el('button','atc-btn','Koupit 1 ks');
    btn.disabled=pocket.full || !wallet.canPay(price);
    if(pocket.full) note.textContent='V tašce už máš maximum.';
    else if(btn.disabled) note.textContent='Chybí ti '+kc(price-wallet.money())+'.';
    btn.onclick=()=>{
      if(!panel.isOpen || !panel.body.contains(btn) || this.offer!==who || !this.canReach(who,8)) return;
      if(!buy()) { note.textContent='Nákup se nezdařil.'; return; }
      panel.close();
      this.hint('LSD je v tašce · I otevřít');
    };
    actions.append(btn);
    panel.body.replaceChildren(art,title,note,actions);
    panel.open();
    return true;
  }
  useItem() {
    if(!this.allowed()) { this.hint('Položku můžeš použít pěšky.'); return false; }
    if(!this.pocket.use(performance.now()/1000)) return false;
    this.hint('✧ Vidiny začínají');
    return true;
  }
}
