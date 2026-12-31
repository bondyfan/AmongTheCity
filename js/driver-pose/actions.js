import { Euler, MathUtils, Quaternion, Vector3 } from 'three';
import { animateGun } from '../gun-models.js';
import { handbrake } from './handbrake.js';

const { clamp, smoothstep }=MathUtils;
const v=new Vector3(), ray=new Vector3(), q=new Quaternion(), angles=new Euler();
const approach=(x,goal,step)=>x+clamp(goal-x,-step,step);

// One simulation clock and one pair of contact frames across camera cuts.
// Only the local driver gets these accessories, on the sprung body, outside
// both camera-specific arm hierarchies. Steering remains the default pose.
export class DriverActions {
  raise=0;
  brake=0;
  reach=0;
  hold=0;
  position=new Vector3();
  rotation=new Quaternion();
  origin=new Vector3();
  direction=new Vector3();
  sampled=new Vector3();
  constructor(car,eye,spec,passenger=null) {
    this.car=car;
    this.eye=eye;
    this.spec=spec;
    this.passenger=passenger;
    if (passenger) {
      this.body=passenger.body;
      this.side=eye.x<0 ? -1 : 1;
      return;
    }
    this.side=eye.x>0 ? -1 : 1;
    this.body=car.mesh.userData.body;
    this.parking=handbrake(eye,spec,this.side);
    this.body.add(this.parking.group);
    this.parking.move(0);
  }

  hide() {
    if (!this.model) return;
    const {root}=this.model;
    root.removeFromParent();
    root.visible=true;
    root.scale.z=1;
    this.model=null;
    this.sampled.set(0,0,0);
    this.room=undefined;
  }

  detach() {
    this.phone?.cancel();
    this.phone=null;
    this.hide();
    this.parking?.group.removeFromParent();
  }

  get focus() { return smoothstep(this.raise,.2,.77); }

  // Ease the existing orbit above the car instead of shooting down at the
  // roof under the centre pixel. The wheel still controls chase distance.
  sight(camera,yaw,pitch) {
    const weight=this.focus;
    if (!weight) return;
    const elevation=(pitch-.26)*.68;
    const drop=camera.position.y-this.body.localToWorld(v.copy(this.eye)).y;
    const tilt=-elevation-Math.atan2(drop,32);
    camera.quaternion.slerp(q.setFromEuler(angles.set(tilt,yaw,0,'YXZ')),weight);
  }

  // Armory still owns draw time, automatic fire, reload and ammunition.
  // Remember a short press until the hand is up, never across an interrupt.
  step(dt,foot,camera,input,pressed,enabled) {
    const {arms:a}=foot, gun=a.gun;
    const held=input.attackHeld, pulled=!this.passenger && !!this.car._hbPrev;
    if (!held) this.waitRelease=false;
    else if (a.waitRelease) this.waitRelease=true;
    if (pulled) this.pullThrough=true;
    if (this.slot!==a.slot || !enabled || pulled) {
      this.pending=false;
      this.hold=0;
      this.slot=a.slot;
    }
    const braking=pulled || this.pullThrough || this.brake>0;
    this.body.getWorldQuaternion(q).invert();
    camera.getWorldDirection(this.direction).applyQuaternion(q);
    const forward=this.passenger ? this.passenger.aim(this) :
      Math.abs(Math.atan2(-this.direction.x,-this.direction.z))<1.8;
    const canAim=enabled && gun && !gun.rocket && forward && !braking;
    if (!canAim) {
      this.pending=false;
      this.hold=0;
      a.pending=0;
      if (held) this.waitRelease=true;
      if (pulled && a.reload) {
        a.reload=0;
        a.onMechanism?.('cancel');
      }
      if (pressed && enabled && gun && !braking)
        foot.feedback(gun.rocket ? 'Bazuku použij pěšky' :
          this.passenger ? this.passenger.hint : 'Zamiř dopředu nebo do strany');
    }
    if (a.reload) this.pending=false;
    else if (canAim && pressed && !this.waitRelease) this.pending=true;
    this.hold=Math.max(0,this.hold-dt);
    const switching=this.model && this.model!==foot.hands.models[a.slot];
    const up=canAim && !switching && (input.mouse.right || held && !this.waitRelease || this.pending || this.hold || a.reload);
    // Both actions pass through a low, open palm above the tunnel. A brake
    // interrupt can go straight there without snapping back to the wheel.
    const away=up || braking || this.raise>0;
    this.reach=approach(this.reach,away ? 1 : 0,dt/.14);
    this.raise=approach(this.raise,up && this.reach===1 ? 1 : 0,dt/.16);
    // On a tap complete one pull, then lower the lever before releasing it.
    if (!this.raise && this.reach===1) {
      this.brake=approach(this.brake,pulled || this.pullThrough ? 2 : 0,dt/(this.brake<1 ? .07 : .115));
      if (this.brake===2) this.pullThrough=false;
    }
    this.parking?.move(smoothstep(this.brake,1,2));
    this.pose(foot,dt);
    if (this.phone) {
      if (away) this.phone.cancel();
      if (away || !this.phone.step(dt,this)) this.phone=null;
    }
    if (this.passenger && this.raise) this.passenger.pose(this,foot.hands);
    if (!gun || !enabled) return;
    const ready=canAim && !this.waitRelease && this.raise===1;
    const action=a.step(dt,{aim:!!(canAim && input.mouse.right),held:!!(ready && held),pressed:ready && this.pending});
    if (ready) this.pending=false;
    if (action==='shot' || a.pending>0) this.hold=.32;
    return action;
  }

  // Sample only when aim in cabin space or the hull changes. Pull the
  // grip towards the shoulder first. A long barrel that still cannot fit
  // uses a shorter display length until the glass is gone.
  clearance(dt) {
    const {car,body,direction,origin}=this;
    const cast=car.mesh?.userData.traceCar;
    if (!cast) return 2;
    if (this.sampled.distanceToSquared(direction)>.0001 || this.damage!==car.damage) {
      this.sampled.copy(direction);
      this.damage=car.damage;
      ray.copy(direction).transformDirection(body.matrixWorld);
      const hit=cast(car,origin,ray,1.3,origin,true);
      this.limit=hit ? Math.max(.08,hit.distance-.048) : 1.3;
    }
    return this.room=Math.min(this.limit,(this.room ?? this.limit)+dt*.85);
  }

  pose(foot,dt) {
    const {parking,brake,raise,side,eye,direction:d,body}=this;
    const a=foot.arms;
    this.weight=smoothstep(this.reach,0,1);
    this.trigger=smoothstep(raise,0,.24);
    this.grasp=Math.max(this.trigger,smoothstep(brake,.2,1));
    this.position.set(eye.x+side*.222,eye.y-.398,eye.z-.22);
    this.rotation.setFromEuler(angles.set(-.83,-side*.22,-side*.33,'YXZ'));
    if (brake) {
      const grab=smoothstep(brake,0,1);
      this.position.lerp(parking.contact,grab);
      // The thumb points along the handle, palm over the leather.
      q.setFromEuler(angles.set(-Math.PI/2,0,side*Math.PI/2,'ZXY')).premultiply(parking.lever.quaternion);
      this.rotation.slerp(q,grab);
    }
    if (!raise) { this.hide(); return; }
    const lift=smoothstep(raise,0,1);
    if (!this.model) {
      this.model=foot.hands.model(a);
      this.model.root.traverse(o=>o.layers.set(0));
      body.add(this.model.root);
    }
    const {root,long,tip}=this.model;
    const kick=Math.min(1,a.kick*27), dip=Math.sin(a.reloadPhase*Math.PI);
    const yaw=this.passenger ? Math.atan2(-d.x,-d.z) : clamp(Math.atan2(-d.x,-d.z),-1.8,1.8);
    const pitch=Math.asin(clamp(d.y,-1,1));
    const aim=lift*(1-.46*dip);
    const turn=Math.sin(yaw), near=Math.max(0,turn*side);
    // The local bore starts behind the grip and ahead of the driver's face.
    // Keep it inside the cab even when looking out a side window.
    if (this.passenger?.bike) v.set(eye.x+side*.095,eye.y-.082,eye.z-.14);
    else if (this.passenger) v.set(eye.x+side*.042,eye.y-.062,eye.z-.074);
    else v.set(eye.x+side*(long ? .195 : .143),eye.y-.032,eye.z-.125-.115*Math.abs(turn));
    body.localToWorld(this.origin.copy(v));
    const room=this.clearance(dt), length=-tip.position.z;
    const extension=this.passenger?.heli ? (long ? .15 : .216) : (long ? .18 : .285);
    const depth=Math.max(-.04-.105*near,Math.min(extension-.092*near,room-length));
    root.scale.z=Math.min(1,(room-depth)/length);
    q.setFromEuler(angles.set(pitch+kick*.105,yaw,-side*(dip*.52+(long ? .23 : .035)),'YXZ'));
    v.add(ray.set(0,-tip.position.y,.037*kick-depth).applyQuaternion(q));
    this.position.lerp(v,aim);
    this.rotation.slerp(q,aim);
    root.quaternion.copy(this.rotation);
    root.position.copy(this.position);
    root.visible=this.trigger>.5;
    if (this.model===foot.hands.models[a.slot]) animateGun(this.model,a,kick);
    this.position.add(v.set(side*.003,long ? -.016 : -.013,.002).applyQuaternion(root.quaternion));
    this.rotation.multiply(q.setFromEuler(angles.set(long ? -.19 : -.26,0,side*.125)));
  }

  transfer(position,rotation) {
    position.lerp(this.position,this.weight);
    // Clear the rim as the wrist opens, then drop onto the grip.
    position.z+=.082*Math.sin(this.weight*Math.PI);
    if (this.phone) position.x+=this.side*.079*Math.sin(this.weight*Math.PI);
    rotation.slerp(this.rotation,this.weight);
  }

  // The merged exterior hull has no dashboard or floor triangles across
  // the cabin cut. Stop a low ray at the fascia before it enters that gap.
  fascia(origin,dir,limit) {
    if (!this.spec) return;
    const local=this.body.worldToLocal(v.copy(origin));
    ray.copy(dir).applyQuaternion(this.body.getWorldQuaternion(q).invert());
    if (ray.z>=0) return;
    const t=(this.spec.dashZ-local.z)/ray.z;
    if (t<=0 || t>limit || local.y+ray.y*t>this.spec.beltY ||
        Math.abs(local.x+ray.x*t)>this.spec.iwF) return;
    return {distance:t,part:'body',material:'metal',anchor:this.body,
      normal:new Vector3(0,0,1).transformDirection(this.body.matrixWorld)};
  }
}
