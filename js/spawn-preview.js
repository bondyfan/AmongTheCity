import * as T from 'three';
import { makeCarMesh } from './vehicles.js';
import { Helicopter } from './helicopter.js';
import { Fighter } from './aircraft.js';
import { envelope, spawnKinds, spawnPose, spawnBlock, touches } from './spawn-space.js';
import { placeVehicle } from './spawn-life.js';
import { PLAYER_SCALE } from './config.js';
import { BIKES, WHEEL_R, bikeGeometry, bikeMaterial } from './bikemodel.js';
import { makeMotoBody } from './motocross/model.js';
import { MX } from './motocross/spec.js';
import { spawnBikeType } from './bike-spawn.js';

function parkedBike(type) {
  const root=type===MX ? makeMotoBody().body : new T.Group();
  root.scale.setScalar(PLAYER_SCALE);
  root.rotation.z=.08;
  if (type===MX) return root;
  const b=BIKES[type], g=bikeGeometry(), ws=b.wheelR/WHEEL_R;
  function part(geometry,y,z) {
    const mesh=new T.Mesh(geometry,bikeMaterial());
    mesh.position.set(0,y,z);
    root.add(mesh);
    return mesh;
  }
  part(g.frame[type],0,0);
  part(g.front[type],b.pivot[1],-b.pivot[0]);
  for (const f of [b.frontF,b.rearF]) part(g.wheel,b.wheelR,-f).scale.set(ws*b.tyre,ws,ws);
  part(g.crank,b.fit.bbY,0).rotation.x=-1.15;
  return root;
}

// Copy only visible geometry and local transforms. Adding a normal car to
// the scene registers wheels in the live vehicle pool, even with no physics.
export function makePreview(kind) {
  const temp=new T.Group();
  const air=kind==='heli' ? new Helicopter(temp,0,0) : kind==='gripen' ? new Fighter(temp,0,0) : null;
  const type=spawnBikeType(kind);
  const src=type!==null ? parkedBike(type) : air?.mesh ?? makeCarMesh(0x3487a1,kind).group;
  src.updateMatrixWorld(true);
  const group=new T.Group();
  group.name='spawn-preview';
  const mat=new T.MeshLambertMaterial({transparent:true,opacity:.59,depthWrite:true,
    vertexColors:true,toneMapped:false});
  src.traverseVisible(o=>{
    if (!o.isMesh || o.name==='Contact shadow') return;
    const mesh=new T.Mesh(o.geometry,mat);
    mesh.matrixAutoUpdate=false;
    mesh.matrix.copy(o.matrixWorld);
    mesh.renderOrder=5;
    group.add(mesh);
  });
  air?.model.release?.();
  air?.dispose?.();
  const {len,wid}=envelope(kind), l=len/2, w=wid/2;
  const lineMat=new T.LineBasicMaterial({transparent:true,opacity:.95,depthTest:false,
    depthWrite:false,toneMapped:false});
  const geo=new T.BufferGeometry().setFromPoints([
    [-w,-l],[-w,l],[w,l],[w,-l],[-w,-l],[-.44,-l],[0,-l-.5],[.44,-l]
  ].map(([x,z])=>new T.Vector3(x,.09,z)));
  const outline=new T.Line(geo,lineMat);
  outline.renderOrder=6;
  group.add(outline);
  return {
    group,
    show(p,clear) {
      group.visible=Number.isFinite(p.y);
      group.position.set(p.x,p.y,p.z);
      group.rotation.y=p.heading;
      mat.color.set(clear ? 0x30efab : 0xff3048);
      mat.emissive.copy(mat.color).multiplyScalar(.12);
      lineMat.color.copy(mat.color);
    },
    dispose() {
      group.removeFromParent();
      mat.dispose(); lineMat.dispose(); geo.dispose();
    }
  };
}

const nearby=(a,b,r)=>a && Math.hypot(a.x-b.x,a.z-b.z)<r;

// A peer who can also place something here checks its own street. Reserve
// the spot until the stamped park event arrives or the short lease expires.
// Simultaneous overlapping requests reject one another before either commits.
export class Placement {
  constructor(ctx) {
    this.ctx=ctx;
    this.leases=new Map();
  }
  block(p) {
    for (const [uid,r] of this.leases) {
      if (performance.now()>=r.until) this.leases.delete(uid);
      else if (touches(p,r.pos)) return 'Místo právě zabírá jiný hráč';
    }
    return spawnBlock(this.ctx,p);
  }
  receive(ev) {
    const {net,player,world}=this.ctx;
    const peer=net?.remotes.get(ev.from);
    if (!peer || !Number.isSafeInteger(ev.token)) return;
    if (ev.type==='spawn-vote') {
      const q=this.pending;
      if (!q || ev.token!==q.token || !q.waiting.delete(ev.from)) return;
      if (!ev.ok) this.reject('U spoluhráče je místo obsazené');
      else if (!q.waiting.size) this.commit();
      return;
    }
    const {kind,x,z,h}=ev;
    if (!spawnKinds.includes(kind) || ![x,z,h].every(Number.isFinite) ||
        !nearby(peer.state,ev,65) || !nearby(player.pos,ev,120)) return;
    const p=spawnPose(world,kind,x,z,h);
    const ok=!(this.pending && touches(p,this.pending.pos)) && !this.block(p);
    if (ok) this.leases.set(ev.from,{pos:p,until:performance.now()+3500});
    net.net.sendEvent({type:'spawn-vote',ok,token:ev.token},ev.from);
  }
  confirm() {
    if (!this.view || this.pending || !this.ctx.allowed()) return;
    const pos=this.pos;
    const reason=this.block(pos);
    if (reason) { this.reject(reason); return; }
    const { net }=this.ctx;
    const waiting=new Set();
    for (const [id,r] of net?.remotes ?? []) if (nearby(r.state,pos,90)) waiting.add(id);
    const token=crypto.getRandomValues(new Uint32Array(1))[0];
    this.pending={pos,waiting,token,until:performance.now()+2600};
    if (!waiting.size) return this.commit();
    this.status('Ověřuji místo u spoluhráčů');
    const {kind,x,z,heading:h}=pos;
    for (const id of waiting) net.net.sendEvent({type:'spawn-check',kind,x,z,h,token},id);
  }
  commit() {
    const {pos:p,until}=this.pending;
    if (!this.ctx.allowed()) return this.cancel();
    if (performance.now()>=until || !nearby(this.ctx.player.pos,p,48)) return this.reject('Zkus to znovu');
    const current=spawnPose(this.ctx.world,p.kind,p.x,p.z,p.heading);
    const reason=this.block(current);
    if (reason || Math.abs(current.y-p.y)>.05) return this.reject(reason || 'Terén se změnil');
    placeVehicle(this.ctx,current);
    this.cancel();
    this.ctx.hint('Vozidlo umístěno');
  }
  reject(reason) {
    this.pending=null;
    this.error=reason;
    this.errorUntil=performance.now()+1300;
    this.status(reason);
  }
  status(reason) {
    this.view.show(this.pos,!reason);
    this.hud.dataset.blocked=reason?'1':'0';
    this.submit.disabled=!!reason;
    this.label.textContent=reason || 'Volné místo';
    this.distanceLabel.textContent=this.distance+' m';
  }
  adjust(action) {
    if (action==='Escape') return this.cancel();
    if (this.pending) return;
    if (action==='Enter') return this.confirm();
    if (action==='ArrowUp') this.distance=Math.min(40,this.distance+1);
    if (action==='ArrowDown') this.distance=Math.max(3,this.distance-1);
    if (action==='ArrowLeft') this.turn+=Math.PI/12;
    if (action==='ArrowRight') this.turn-=Math.PI/12;
    this.errorUntil=0;
    this.update(true);
  }
  begin(kind,title) {
    if (!spawnKinds.includes(kind) || !this.ctx.allowed()) return false;
    this.cancel();
    this.kind=kind;
    this.distance=kind==='gripen'?26:kind==='heli'?16:kind==='bus'?11:7;
    this.turn=Math.PI;
    this.view=makePreview(kind);
    this.ctx.scene.add(this.view.group);
    const hud=this.hud=document.createElement('div');
    hud.id='spawn-tools';
    hud.setAttribute('role','toolbar');
    hud.setAttribute('aria-label','Umístění vozidla');
    hud.innerHTML=`<div><strong></strong><span role="status"></span></div>
      <div class="spawn-controls">
        <button data-key="ArrowDown" aria-label="Přiblížit" title="Přiblížit (↓)">−</button>
        <span class="spawn-distance"></span>
        <button data-key="ArrowUp" aria-label="Oddálit" title="Oddálit (↑)">+</button>
        <button data-key="ArrowLeft" aria-label="Otočit doleva" title="Otočit doleva (←)">↶</button>
        <button data-key="ArrowRight" aria-label="Otočit doprava" title="Otočit doprava (→)">↷</button>
        <button data-key="Enter">Umístit <kbd>Enter</kbd></button>
        <button data-key="Escape" aria-label="Zrušit" title="Zrušit (Esc)">✕</button>
      </div>
      <small>Směr kamery · ↑ ↓ vzdálenost · ← → otočení · Esc zrušit</small>`;
    hud.querySelector('strong').textContent=title;
    this.label=hud.querySelector('[role=status]');
    this.submit=hud.querySelector('[data-key=Enter]');
    this.distanceLabel=hud.querySelector('.spawn-distance');
    hud.addEventListener('mousedown',e=>e.stopPropagation());
    hud.addEventListener('click',e=>{
      const key=e.target.closest('button')?.dataset.key;
      if (key) this.adjust(key);
    });
    this.onKey=e=>{
      if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      const key=e.code==='NumpadEnter'?'Enter':e.code;
      if (!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Escape','Enter'].includes(key)) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      if (!e.repeat || key.startsWith('Arrow')) this.adjust(key);
    };
    // The street stays interactive for a right-drag to aim. Only a genuine
    // left click outside the controls cancels, including with touch capture.
    let press=null;
    const outside=e=>e.target===this.ctx.canvas && document.elementFromPoint(e.clientX,e.clientY)===this.ctx.canvas;
    const events=this.events=new AbortController();
    const opts={capture:true,signal:events.signal};
    window.addEventListener('pointerdown',e=>{
      if (e.isPrimary && e.button===0) press=outside(e) ? e.pointerId : null;
    },opts);
    window.addEventListener('pointercancel',e=>{ if (press===e.pointerId) press=null; },opts);
    window.addEventListener('pointerup',e=>{
      if (e.pointerId!==press) return;
      press=null;
      if (outside(e)) this.cancel();
    },opts);
    window.addEventListener('keydown',this.onKey,opts);
    document.body.append(hud);
    this.errorUntil=0;
    this.update(true);
    return true;
  }
  update(force=false) {
    if (!this.view) return;
    if (!this.ctx.allowed()) return this.cancel();
    const now=performance.now();
    if (this.pending) {
      if (now>=this.pending.until) this.reject('Místo se nepodařilo ověřit');
      return;
    }
    if (!force && now<this.next) return;
    this.next=now+66;
    const {player,world,yaw}=this.ctx;
    const h=yaw(), d=this.distance;
    const round=n=>Math.round(n*100)/100;
    const x=round(player.pos.x-Math.sin(h)*d), z=round(player.pos.z-Math.cos(h)*d);
    const angle=h+this.turn;
    this.pos=spawnPose(world,this.kind,x,z,round(Math.atan2(Math.sin(angle),Math.cos(angle))));
    this.status(this.block(this.pos) || (now<this.errorUntil ? this.error : ''));
  }
  cancel() {
    if (!this.view) return;
    this.events.abort();
    this.hud.remove();
    this.view.dispose();
    this.view=this.hud=this.pending=this.submit=this.label=this.distanceLabel=null;
  }
}
