import * as THREE from 'three';
import { avatars, peopleReady } from '../../characters/avatars.js';
import { decodeLook, encodeLook, lookCodeFor, missingModel, validLook, withCut } from '../../characters/appearance.js';
import { baseId } from '../../identity.js';
import { appointment } from './menu.js';
import { Barber, floor, location } from './staff.js';

const center = location(0,5);
const { smoothstep, lerp } = THREE.MathUtils;
const duration = 4.4;

class Visit {
  phase = 'sit';
  elapsed = 0;
  approach = 0;
  angle = .46;
  target = .46;
  head = new THREE.Vector3();
  focus = new THREE.Vector3();

  constructor(barber, player, host, code, close) {
    this.barber = barber;
    this.player = player;
    this.host = host;
    this.actor = player._cit;
    this.code = code;
    this.original = this.choice = this.actor.cut || '';
    this.standing = new THREE.Vector3(player.pos.x,player.y,player.pos.z);
    this.heading = player.heading;
    this.head.copy(barber.seat);
    this.head.y += 1.28;
    this.focus.copy(this.head);
    this.actor.haircut(this.original,true);
    player.speed = 0;
    this.ui = appointment(this,()=>{
      this.actor.haircut(this.original);
      if (this.player._cit === this.actor && player.canReskin()) {
        this.actor.standPose();
        player.mesh.position.set(player.pos.x,player.y,player.pos.z);
        player.mesh.rotation.y = player.heading;
      }
      close();
    });
  }

  preview(cut) {
    this.choice = cut;
    this.actor.haircut(cut,true);
  }

  turn(step) {
    if (this.phase==='choose') this.target = step ? THREE.MathUtils.clamp(this.target+step*.67,-1.62,1.62) : 0;
  }

  start() {
    this.elapsed = 0;
    this.phase = 'cut';
    this.target = .9;
    this.actor.haircut(this.original,true);
  }

  // Keep the physics and save position in the clear aisle. Only the visible
  // body moves into the solid chair, then back to the exact starting spot.
  pose(dt) {
    const {actor,barber,player} = this;
    if (!this.host.available() || actor !== player._cit || barber.chair.hidden ||
        Math.hypot(player.pos.x-this.standing.x,player.pos.z-this.standing.z)>.35 || Math.abs(player.y-floor)>.26) {
      this.ui.close();
      return false;
    }
    const t = this.elapsed += dt;
    const sitting = this.phase==='sit', leaving = this.phase==='leave';
    const progress = sitting ? t : leaving ? 1-t : 1;
    const fold = smoothstep(progress,.38,.96);
    const toward = smoothstep(progress,0,.79);
    const scale = actor.parts.cluster.scale.x*actor.group.scale.x;
    const drop = actor.avatar.rig.dims.hipY*scale-.675;
    const pos = actor.group.position;
    pos.lerpVectors(this.standing,barber.seat,toward);
    pos.y -= drop*fold;
    const turn = Math.atan2(Math.sin(this.heading-barber.yaw),Math.cos(this.heading-barber.yaw));
    actor.group.rotation.y = barber.yaw+turn*(1-smoothstep(progress,.05,.67));
    if (fold>0) {
      actor.sitPose(fold,.17,true);
      actor.parts.head.rotation.x = -.03*fold*(1+Math.sin(t*1.6));
    }
    else actor.walk(toward*2.7,.65,0,1.2);
    actor.parts.headS.getWorldPosition(this.head);
    if (sitting && t>=1) {
      this.phase = 'choose';
      this.ui.ready();
    } else if (this.phase==='cut') {
      this.approach = smoothstep(t,0,.83)*(1-smoothstep(t,duration-.87,duration));
      this.ui.bar.value = t/duration;
      this.target = 1.03-.86*smoothstep(t,1.3,duration);
      if (t>duration*.55 && actor.cut !== (this.choice || null)) actor.haircut(this.choice,true);
      if (t>=duration) {
        this.phase = 'leave';
        this.elapsed = 0;
        this.ui.paint();
      }
    } else if (leaving && t>=1) {
      const code = withCut(this.code,this.choice);
      this.ui.close();
      this.host.commit(code);
      return false;
    }
    this.angle = lerp(this.angle,this.target,1-Math.exp(-dt*6));
    return true;
  }

  frame(camera,dt) {
    const {barber,angle,phase} = this;
    const choose = phase==='choose', portrait = camera.aspect<=1;
    const focus = this.focus;
    const k = 1-Math.exp(-dt*11);
    focus.lerp(this.head,k);
    const rect = choose && this.ui.card.getBoundingClientRect();
    // Keep 45 cm around the HG face and crest above the bottom panel.
    // Leave the framing fixed while the customer compares cuts.
    const fit = choose && portrait && this.actor.headAvatar.meta?.hg;
    const halfHeight = fit ? .225 / Math.max(.5,rect.top/innerHeight) : 0;
    const d = fit ? halfHeight/Math.tan(Math.PI/10) : choose ? .8 : 1.02;
    const eye = camera.position.copy(focus);
    eye.addScaledVector(barber.forward,Math.cos(angle)*d);
    eye.addScaledVector(barber.right,Math.sin(angle)*d);
    eye.y += choose ? .18 : .23;
    const at = focus.clone();
    at.y += choose ? .106 : .085;
    camera.lookAt(at);
    if (choose) {
      const side = new THREE.Vector3(1,0,0).applyQuaternion(camera.quaternion);
      if (portrait) at.y -= fit ? halfHeight-.225 : .137;
      else at.addScaledVector(side, (innerWidth-rect.left)/innerHeight*.245);
      camera.lookAt(at);
    }
    return choose ? 36 : 45;
  }
}

export class Salon {
  staff = [];
  constructor(batch) { this.batch = batch; }

  step(dt,p) {
    if (Math.abs(p.y-floor)>3.5 || Math.abs(p.pos.x-center.x)>26 || Math.abs(p.pos.z-center.z)>26) {
      if (this.staff.length) this.dispose();
      return;
    }
    if (!this.staff.length && peopleReady() && avatars().some(a=>a.kind==='adult')) {
      for (let i=0;i<6;i++) this.staff.push(new Barber(this.batch.scene,this.batch.fittings,i));
    }
    for (const b of this.staff) b.step(dt,p,this.visit?.barber===b ? this.visit : null);
  }

  nearest(p) {
    const head = p._cit?.headAvatar;
    if (Math.abs(p.y-floor)>.24 || !p._cit?.haircut || !(head?.ranges?.head || head?.meta?.hg)) return null;
    let best = 1.54, match = null;
    for (const b of this.staff) {
      if (!b.chair || b.chair.hidden) continue;
      const d = Math.hypot(p.pos.x-b.seat.x,p.pos.z-b.seat.z);
      if (d<best) { best=d; match=b; }
    }
    return match;
  }

  hint(p) {
    const b = this.nearest(p);
    return b ? 'E · Nechat se ostříhat · '+b.name : 'Přijdi ke křeslu';
  }

  use(p,host) {
    const b = this.nearest(p);
    if (!b || this.visit) return false;
    // The displayed body may be a temporary substitute for a missing save.
    // Apply the cut to the registered identity, including all creator edits.
    const actor = p._cit;
    const saved = lookCodeFor(baseId()) || (actor.parts.cluster.hgFace ? '' :
      encodeLook({head:actor.headAvatar.id,body:actor.avatar.id}));
    const code = validLook(saved), look = decodeLook(code);
    if (!host.available() || !look || missingModel(saved) || look.body !== actor.avatar.id || look.head !== actor.headAvatar.id) {
      host.unavailable();
      return true;
    }
    this.visit = new Visit(b,p,host,code,()=>{ this.visit=null; });
    return true;
  }
  dispose() {
    this.visit?.ui.close();
    for (const b of this.staff) b.dispose();
    this.staff.length = 0;
  }
}
