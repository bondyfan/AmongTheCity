import { Batch } from '../panel-view.js';
import { boxHit } from '../interior-ray.js';
import { windowsFor } from './window-layout.js';
import { movingParts } from './window-fittings.js';

const approach=(value,target,step)=>value+Math.sign(target-value)*Math.min(step,Math.abs(target-value));
const nextDrop=drop=>drop<.3?.35:drop<.65?.7:drop<.99?1:0;

// Negative home tags reserve the existing WebGPU pane for real room fittings.
// The surviving glass stays in the facade batch, with its own damage mask.
function tag(model,b,value) {
  const attr=model._homeAttr;
  if (!attr || b.dead || attr.getX(b.glassIndex)===value) return;
  attr.setX(b.glassIndex,value);
  attr.needsUpdate=true;
}

function advance(w,dt) {
  const {state}=w;
  const before=w.travel, drop=w.drop;
  // Stow the blind before turning the handle. Reverse the sequence to lower it.
  w.drop=approach(drop,state.open || before>0?0:state.drop,1.3*dt);
  w.travel=approach(before,state.open && w.drop===0?1:0,1.72*dt);
  const a=Math.max(0,(w.travel-.2)/.8);
  w.angle=w.limit*a*a*(3-2*a);
  return before!==w.travel || drop!==w.drop;
}

function sight(model,w,player) {
  const pos=player.pos, o={x:pos.x,y:player.y+1.53,z:pos.z};
  const d={x:w.x-o.x,y:w.leaf.y-o.y,z:w.z-o.z};
  let clear=true;
  model.tracePieces(o,d,1,b=>{
    if (!b.dead && (b.kind==='wall' || b.kind==='ext' || b.kind==='prop') && boxHit(b,o,d,.94,model)) clear=false;
  });
  return clear;
}

// Only the floor in reach has geometry. Remember choices by opening, even
// across a stream-out. No building or mesh references go into the ledger.
export class Casements {
  positions=new Map();
  list=[];

  step(dt,model,fi,player) {
    if (!model || model.damaged || model.roomsHidden || !model.interiorBuilt) return this.clear();
    const pos=player.pos;
    const fresh=model!==this.model || fi!==this.fi || this.version!==model._ver ||
      (this.x-pos.x)**2+(this.z-pos.z)**2>4**2;
    if (fresh) {
      this.clear();
      this.model=model;
      this.fi=fi;
      this.x=pos.x;
      this.z=pos.z;
      this.version=model._ver;
      this.list=windowsFor(model,fi,pos,this.positions);
      this.batch=new Batch(model.group);
    }
    let dirty=fresh;
    for (const w of this.list) {
      if (advance(w,dt)) dirty=true;
      else if (w.angle && model.hasCracks) moveCracks(w);
    }
    if (!dirty) return;
    const items=[];
    model.openCasements=null;
    for (const w of this.list) {
      const b=w.pane;
      items.push(...w.fixed);
      movingParts(w,items);
      tag(model,b,(w.bit===2?-4:-2)-(w.angle>0?1:0));
      if (w.angle>0) {
        // Keep the collision piece acyclic for damage snapshots.
        b.casement??={c:w.c,s:w.s,hinge:w.hinge,middle:w.middle,height:w.height,bit:w.bit};
        (model.openCasements??=[]).push(w);
      } else if (b.casement) delete b.casement;
      moveCracks(w);
    }
    this.batch.draw(items);
    for(const [key,mesh] of Object.entries(this.batch.meshes)) {
      mesh.name='casements:'+key;
      mesh.receiveShadow=true;
      mesh.castShadow=key!=='glass';
    }
  }

  near(player,yaw,mobile) {
    if (!this.model || Math.abs(player.y-this.model.plan.floors[this.fi].y)>.85) return;
    let best=Infinity, target;
    for (const w of this.list) {
      const dx=player.pos.x-w.x,dz=player.pos.z-w.z;
      const z=dx*w.s+dz*w.c, x=dx*w.c-dz*w.s;
      if (z<.1 || z>1.91 || Math.abs(x)>w.pane.hx+.26 || w.pane.dead) continue;
      const facing=Math.cos(yaw-w.yaw);
      if (facing<.46) continue;
      const aim=x-z*Math.sin(yaw-w.yaw)/facing;
      if (Math.abs(aim)>w.pane.hx+.14) continue;
      const score=z+.52*Math.abs(aim);
      if (score>=best || !sight(this.model,w,player)) continue;
      best=score;
      target={w,cord:mobile && aim<-.46*w.pane.hx};
    }
    return target;
  }

  hint({w,cord},mobile) {
    const verb=w.state.open?'zavřít':'otevřít';
    const blind=w.state.drop>=.99?'vytáhnout roletu':'stáhnout roletu';
    if (mobile) return cord?'Akce · '+blind:'Akce · '+verb+' okno · roleta vlevo';
    return 'E '+verb+' okno · K '+blind;
  }

  use({w,cord},blind) {
    if (blind || cord) {
      w.state.open=false;
      w.state.drop=nextDrop(w.state.drop);
    } else {
      w.state.open=!w.state.open;
      if (w.state.open) w.state.drop=0;
    }
    // Keep only coordinates and the address across a visit or a stream-out.
    w.state.opening=w.state.open ? {id:this.model.f._id,fi:this.fi,x:w.x,z:w.z,
      floor:this.model.plan.floors[this.fi].y} : null;
    this.positions.set(w.key,w.state);
  }

  streetOpening(player,sim) {
    let best=4*4, nearest;
    for (const {opening} of this.positions.values()) {
      if (!opening || Math.abs(player.y-opening.floor)>1.6) continue;
      const d=(player.pos.x-opening.x)**2+(player.pos.z-opening.z)**2;
      if (d>=best) continue;
      const m=sim.models.get(opening.id);
      if (!m?.interiorBuilt || !m.plan.floors[opening.fi]) continue;
      best=d;
      nearest=opening;
    }
    return nearest;
  }

  clear() {
    if (!this.model) return;
    const m=this.model;
    for (const w of this.list) {
      delete w.pane.casement;
      if (this.version===m._ver) tag(m,w.pane,w.pane.home??0);
      w.angle=0;
      moveCracks(w);
    }
    m.openCasements=null;
    this.batch.clear();
    this.batch=this.model=null;
    this.list=[];
  }
}

// A fracture on the movable light rides the same hinge as its glass. Damage
// is still stored in the original facade coordinates for repair and reload.
function moveCracks(w) {
  const b=w.pane, section=b.plain?b:b.sections?.[w.bit===2?1:0];
  const mark=section?.cracks;
  if (!mark) return;
  if (b.plain && (b.dead || (mark.userData.hitU>0)!==(w.bit===2))) return;
  const dx=section.x-b.x,dz=section.z-b.z;
  const u=w.c*dx-w.s*dz-w.hinge;
  const x=w.hinge+Math.cos(w.angle)*u,z=w.angle ? .065-Math.sin(w.angle)*u : 0;
  mark.position.set(b.x+w.c*x+w.s*z,section.y,b.z-w.s*x+w.c*z);
  mark.rotation.y=section.yaw+w.angle;
}
