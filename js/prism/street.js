import * as THREE from 'three';
import { PLAYER_SCALE } from '../config.js';
import { makeCitizen } from '../citizen.js';
import { pickOutfit } from '../wardrobe.js';
import { rng } from '../seeded.js';
import { region, regionId } from '../regions.js';
import { worldT } from '../worldclock.js';
import { segment, trace } from '../foot-trace.js';
import { drawMark, MARK_COLOR } from '../mapmarks.js';
import { makePanel } from '../panel.js';
import { offerPanel } from './choice.js';
import { Exchange } from './exchange.js';
import { RouteIndex, pose } from './routes.js';
import { Pocket, LEVELS } from './inventory.js';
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
  constructor({scene, world, player, wallet, input, allowed, hint, cars, sound, shared=false}) {
    Object.assign(this,{scene,world,player,wallet,allowed,hint,cars,sound,shared});
    this.pocket=new Pocket(wallet);
    this.vision=new Vision(this.pocket,world);
    this.actors=new Map();
    this.marks=[];
    this.panel=makePanel({title:'Pouliční dealer',narrow:true,onClose:()=>{this.offer=null;if(!this.exchange) this.resumeRoute();}});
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
  resumeRoute() {
    const route=this.held;
    if(!route) return;
    route.pauseTotal=(route.pauseTotal??0)+Math.max(0,this.time-route.pausedAt);
    delete route.pausedAt;
    this.held=null;
  }
  stopExchange() {
    this.exchange?.dispose();
    this.exchange=null;
    if(!this.offer) this.resumeRoute();
  }
  close() {
    this.stopExchange();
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
    if(this.exchange?.actor===a) this.stopExchange();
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
      if(this.held===route) {
        a.body.standPose();
        group.rotation.y=Math.atan2(a.x-x,a.z-z);
      } else a.body.walk(mark.stride,mark.speed/1.4,0,mark.speed);
      a.pin.visible=d<48 && this.held!==route;
      a.pin.scale.setScalar(.38+d*.018);
      if(d<closest && d<=3.3 && this.canReach(a,3.3)) {this.near=a;closest=d;}
    });
    for(const a of this.actors.values()) if(a.time!==time) this.remove(a);
    if(this.exchange) {
      const t=(performance.now()-this.exchange.started)/1000;
      if(t>=2.12) this.hint(this.exchange.receipt);
      if(t>=2.12 || !this.allowed() || document.body.dataset.panelOpen ||
          !this.canReach(this.exchange.actor,12)) this.stopExchange();
      else this.exchange.frame(t);
    }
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
    this.stopExchange();
    const who=this.offer=this.near;
    // Keep the shared clock authoritative for other clients.
    if(!this.shared) {
      this.held=who.route;
      this.held.pausedAt=this.time;
    }
    const {panel,pocket,wallet}=this;
    const buy=pocket.offer();
    this.sound?.prepare();
    offerPanel(panel,pocket,wallet,n=>{
      if(this.offer!==who || !this.canReach(who,8) || !buy(n)) return false;
      const receipt='LSD × '+n+' v tašce · I otevřít';
      if(this.player._cit) {
        this.exchange=new Exchange(who,this.player,n);
        this.exchange.stopSound=this.sound?.play();
        this.exchange.receipt=receipt;
      } else this.hint(receipt);
      panel.close();
      return true;
    });
    panel.open();
    return true;
  }
  useItem(level=1) {
    if(!this.allowed()) { this.hint('Položku můžeš použít pěšky.'); return false; }
    if(!this.pocket.use(performance.now()/1000,level)) return false;
    this.stopExchange();
    this.hint('✧ '+LEVELS[level-1]+(level===3?' · Podívej se nad střechy':''));
    return true;
  }
}
