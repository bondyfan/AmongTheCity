import { Group, Mesh, Sphere, Vector3 } from 'three';
import { avatar } from '../characters/avatars.js';
import { seatedBody, whoIs } from '../characters/seated.js';
import { casualties, stockBodies } from '../characters/fallen-driver.js';
import { collapsePose, silhouette, plainSilhouette } from './collapse.js';
import { seatX, SIT_DROP } from '../seating.js';
import { makeCabinShell, seatAnchor } from '../vehicles.js';
import { licence } from './licence.js';
import { driverGlass, glassFor, glazing } from './glazing.js';
import { DriverRig } from './rig.js';
import { fleets, handwheelSteer, turnWheel } from './wheel.js';
import { saloon } from '../transit/saloon.js';
import { boardingDoors, doorsMovingOrOpen } from '../transit/doors.js';
import { transitBody } from '../transitbody.js';

const bounds = new Sphere();
const empty = [];

function occupant(car, player, state) {
  if (state.fallen || state.injured) return (state.fallen ?? state.injured).body;
  if (car.patrolCrew) return state.driver===undefined ? car.patrolCrew.seats[0] : null;
  if (state.door || car._victim || car.driver?.dead) return;
  if (player?.inCar === car && player.seat === 0) {
    // The local rig owns both hands in first person. During a door
    // animation the boarding code owns the shoulders as well.
    if (player.doorAnim || player.exiting || player.boarding || car.mesh.userData.cabin) return;
    return player._cit;
  }
  if (state.driver !== undefined) return state.driver?.cit;
  if (state.lit && (car.ai || car.pursuit) &&
      (state.born?.dKey?.startsWith('@civ') || state.born?.dKey==='@police')) return state.born.dKey;
}

function create(car, driver) {
  const seat = seatAnchor(car);
  const own = typeof driver === 'string';
  let cit = driver;
  if (own) {
    const id = whoIs(driver)?.body, body = id && avatar(id);
    if (!body) return;
    cit = seatedBody(body,null,true);
    cit.group.position.x = seatX(seat.x);
    cit.group.position.y += seat.y;
    cit.group.position.z = seat.z;
  } else if (!car.patrolCrew && (!cit.human || (cit.group.parent !== car.mesh.userData.body &&
    casualties.get(car.mesh.userData.carState.body)?.body!==cit))) return;

  // This group is visited by the WebGPU colour pass only. It never joins
  // the simulation, the raycast hulls or the first-person camera graph.
  const root = new Group();
  root.matrixAutoUpdate = false;
  const cabin = makeCabinShell(car);
  const glass = new Mesh(undefined,glazing);
  glass.finishSource = car.mesh.userData.carState.body;
  root.add(cabin,glass);
  if (own) root.add(cit.group);
  const rig = cit?.human ? new DriverRig(cit,seat,cabin.userData.spec) : null;
  const index=car.mesh.userData.fleetIndex;
  const riders=own && transitBody(car) ? saloon(root,index ?? 0,car.kind) : empty;
  return { car, driver, cabin, root, rig, glass, own, riders, shown:false };
}

// Keep the private skeleton alive across camera cuts, independently of the
// small queue of detailed cars. At rest the distant silhouette is immutable.
function prepareCasualty(f,frame,near) {
  const entry=f.detail ??= create(f.car,f.body);
  if (!entry) return;
  if (near && !f.st.door && f.body.group.parent!==entry.root) entry.root.add(f.body.group);
  if (entry.posed===frame) return entry;
  entry.posed=frame;
  const {rig,cabin}=entry;
  const attached=f.mesh.userData.cabin;
  const data=(attached ?? cabin).userData;
  if (!attached) turnWheel(data,handwheelSteer(f.car));
  if (f.plan) collapsePose(rig,f,data.steering);
  rig.update(data.steering,frame);
  if (f.plan) silhouette(rig,f);
  entry.time=f.t;
  if (f.st.door) f.body.group.updateMatrixWorld(true);
  return entry;
}

function packCasualty(draws,hull,offset,reserve) {
  const f=casualties.get(hull);
  if (!f?.plan) return;
  // Never reuse the upright hit-test portrait, even if the people bank is
  // unavailable. Keep the passenger row untouched.
  const a=f.silhouette && f.detail.time===f.t ? f.silhouette : plainSilhouette(f);
  const row=draws.instances[offset+28];
  draws.instances[offset+28]=-4;
  draws.instances[offset+31]=draws.boneCount/16;
  draws.bones=reserve(draws.bones,draws.boneCount+a.length);
  draws.bones.set(a,draws.boneCount);
  draws.bones[draws.boneCount+3]=row;
  draws.boneCount+=a.length;
}

export class StreetCrew {
  active = new Map();
  nearby = [];

  prepare(scene, camera, frustum, player, settings, frame) {
    // A peer owns the car we joined. Its driver is a world-space citizen
    // outside the local fleet. Fit the arms in cabin coordinates without
    // reparenting the peer or disturbing the network and hit-test transforms.
    const ride=player?.inCar;
    const data=ride?.proxy && player.seat>0 && ride.mesh?.userData;
    const peer=data?.carState?.driver?.cit;
    const cabin=data?.cabin?.userData;
    if (peer?.human && peer.group.visible && cabin?.steering) {
      if (this.peerRig?.cit!==peer || this.peerRig.spec!==cabin.spec) {
        const seat=seatAnchor(ride);
        const origin=new Vector3(seatX(seat.x),seat.y-SIT_DROP,seat.z);
        this.peerRig=new DriverRig(peer,seat,cabin.spec,origin);
      }
      turnWheel(cabin,ride.steer);
      this.peerRig.update(cabin.steering,frame);
    } else this.peerRig=null;
    const cars = fleets.get(scene) ?? empty;
    const low = settings.preset==='low';
    const limit = low ? 2 : settings.preset==='ultra' ? 5 : 4;
    const range = low ? 9 : 13;
    const queue = this.nearby;
    queue.length = 0;
    for (const car of cars) {
      const group = car.mesh;
      if (!group.visible || group.parent!==scene) continue;
      const d2 = group.position.distanceToSquared(camera.position);
      const state = group.userData.carState;
      const f=state?.fallen ?? state?.injured;
      if (f?.body && d2<=85*85) {
        const newPassenger=!f.detail?.rig.limited && (state.passenger || car.seats?.[1]);
        if (state.door || (f.plan && (f.detail?.time!==f.t || newPassenger)))
          prepareCasualty(f,frame,false);
      }
      const boarding=!!car.patrolCrew || !!car.ai?.roadside || doorsMovingOrOpen(car);
      const reach=boarding ? 18 : range;
      if (group.userData.lod?.far_ || d2 > (reach+3)**2) continue;
      if (!state?.body.geometry.userData.panes || !state.body.visible) continue;
      const current = this.active.get(state.body);
      if (!current && d2>reach*reach) continue;
      const driver = occupant(car,player,state);
      if (!driver && (!car.patrolCrew || f)) continue;
      if (!car.patrolCrew && typeof driver !== 'string' && !driver.parts?.cluster?.layers.test(camera.layers)) continue;
      if (!state.body.geometry.boundingSphere) state.body.geometry.computeBoundingSphere();
      if (!frustum.intersectsSphere(bounds.copy(state.body.geometry.boundingSphere).applyMatrix4(state.body.matrixWorld))) continue;
      const priority = player?.inCar===car || player?.transitRide?.vehicle===car ? -1
        : d2*(boarding ? .05 : f ? .38 : current ? .76 : 1);
      queue.push({car,driver,hull:state.body,priority,f});
    }
    queue.sort((a,b)=>a.priority-b.priority);
    for (let i=0; i<Math.min(limit,queue.length); i++) {
      const {car,driver,hull,f} = queue[i];
      let entry = this.active.get(hull);
      if (!entry || entry.driver!==driver) {
        this.drop(hull);
        entry = f ? prepareCasualty(f,frame,true) : create(car,driver);
        if (!entry) continue;
        this.active.set(hull,entry);
        if (entry.own) stockBodies.set(hull,entry);
      } else if (f) prepareCasualty(f,frame,true);
      entry.frame = frame;
      entry.shown = false;
      const { cabin, root, rig } = entry;
      // The patrol can have just a passenger, or nobody seated while
      // someone crosses the sill. Keep the panes open for the real bodies.
      if (car.patrolCrew) {
        const passenger=car.patrolCrew.seats[1];
        if (driver && !f && driver.group.parent!==root) root.add(driver.group);
        if (passenger && passenger.group.parent!==root) root.add(passenger.group);
      }
      // Use the live cabin when a passenger looks across from inside.
      const attached = car.mesh.userData.cabin;
      cabin.visible = !attached;
      const data = (attached ?? cabin).userData;
      if (!f) {
        if (!attached) turnWheel(data,handwheelSteer(car));
        const action = player?.driverAction;
        const local=action?.car===car && driver===player._cit ? action : null;
        if(!attached) data.phone?.update(local?.phone);
        const check=entry.own && rig && car.ai?.roadside;
        if (entry.check && !check) {
          rig.cit.sitPose(1,1);
          rig.cit.mouth?.(0);
        }
        entry.check=check;
        rig?.update(data.steering,frame,check ? check.driverPose(rig) : local);
        if (check || entry.licence) licence(entry,check);
      }
      entry.openings = boardingDoors(entry);
      root.matrix.copy(car.mesh.userData.body.matrixWorld);
      root.updateMatrixWorld(true);
    }
    for (const [hull, entry] of this.active) if (entry.frame!==frame) this.drop(hull);
    queue.length = 0;
  }

  pack(draws, hull, g, offset, reserve) {
    // At distance an unavailable portrait still needs a silhouette (-2).
    if (hull.userData.patrolPassenger && draws.instances[offset+29]===-1) draws.instances[offset+29]=-2;
    const entry = this.active.get(hull);
    if (!entry || g!==hull.geometry) return packCasualty(draws,hull,offset,reserve);
    const glass = glassFor(g,entry.cabin.userData.spec,entry.openings);
    const {count,spans} = glass;
    if (!count) return packCasualty(draws,hull,offset,reserve);
    entry.shown = true;
    const geo=entry.glass.geometry = driverGlass(entry,g,glass);
    entry.glass.visible = geo.index.count>0 && !entry.car.mesh.userData.cabin;
    // Negative portrait sentinel selects the real cabin. The spans begin
    // immediately after the usual cabin and door records.
    draws.instances[offset+28] = -3;
    draws.instances[offset+29] = count;
    draws.bones = reserve(draws.bones,draws.boneCount+spans.length);
    draws.bones.set(spans,draws.boneCount);
    draws.boneCount += spans.length;
  }

  traverse(scene, visit) {
    scene.traverseVisible(visit);
    for (const entry of this.active.values()) if (entry.shown) entry.root.traverseVisible(visit);
  }

  drop(hull) {
    const entry = this.active.get(hull);
    entry?.slide?.dispose();
    // An injured driver can inherit the exact stock skeleton. Release
    // the conversation pose without overwriting a collapse in progress.
    if (entry?.check && entry.car.mesh.userData.carState.injured?.body===entry.rig.cit) {
      entry.rig.cit.sitPose(1,1);
      entry.rig.cit.mouth?.(0);
    }
    if (entry?.car.patrolCrew) {
      for (const body of entry.car.patrolCrew.seats)
        if (body?.group.parent===entry.root) entry.root.remove(body.group);
    }
    if (entry?.own) {
      for (const rider of entry.riders) rider.dispose();
      stockBodies.delete(hull);
      entry.rig.cit.dispose();
    }
    this.active.delete(hull);
  }

  dispose() {
    this.peerRig = null;
    for (const hull of this.active.keys()) this.drop(hull);
  }
}
