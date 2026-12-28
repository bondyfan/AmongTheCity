// Bodies on a lead follow the walking population. An incident or a death
// detaches the dog from its owner's schedule and from garden streaming.
import * as THREE from 'three';
import { PROP, DOG_BREEDS } from './pedprops.js';
import { PLAYER_SCALE } from './config.js';
import { createDogVisuals } from './dog-visuals.js';
import { makeDog, stepDog } from './dogwalk.js';
import { defend, stepLoose, collapse, stepSignals, stepRecoil, yardDog, patrol } from './dog-behavior.js';
import { dogRay, dogCover } from './dog-shot.js';
import { plantPaws } from './dog-gait.js';
import { dogRig, dogPose, JOINT, POSE_SIZE } from './dog-rig.js';
import { dogSounds } from './dog-sound.js';

const rigs = new Map(DOG_BREEDS.map(b=>[b,dogRig(b)]));
const root = new THREE.Matrix4(), joint = new THREE.Matrix4(), pose = new Float32Array(POSE_SIZE);
const FAR = 135;
const DOG_MAX = 80;
const SEG = 6;
const LEAD_W = .011;
const LEAD_TINTS = [0x2b211a, 0x2b211a, 0x8a1f1c, 0x15171a, 0x23466e];
const _c = new THREE.Color(), _h = new THREE.Vector3();
const _o = { x: 0, z: 0, h: 0, speed: 0, side: 1, hx: 0, hz: 0, mode: 'walk' };
const near = (a,b) => (a.x-b.x)**2 + (a.z-b.z)**2 <= FAR*FAR;

export class Dogs {
  constructor(scene, env = {}) {
    this.scene = scene;
    this.env = {groundY:()=>0,hourOf:()=>12,sound:dogSounds(),...env};
    this.visuals = createDogVisuals(scene,DOG_MAX);
    this.mesh = this.visuals.mesh;
    this.now = 0;
    this.visible = [];
    this.loose = new Map();
    this.yards = new Map();
    this.fallen = new Map();
    // the leads: each a flat strip seen from the side and another seen from
    // above, so it has some width from wherever it is looked at
    const nv = DOG_MAX * (SEG + 1) * 4, idx = [];
    for (let d = 0; d < DOG_MAX; d++) for (let r = 0; r < 2; r++) for (let i = 0; i < SEG; i++) {
      const a = d * (SEG + 1) * 4 + r * (SEG + 1) * 2 + i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const g = new THREE.BufferGeometry();
    this.lpos = new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.lcol = new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const nor = new Float32Array(nv * 3);
    for (let i = 0; i < nv; i++) nor[i * 3 + 1] = 1;
    g.setAttribute('position', this.lpos);
    g.setAttribute('color', this.lcol);
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setIndex(idx);
    this.leads = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    this.leads.frustumCulled = false;
    this.leads.name = 'vodítka';
    g.setDrawRange(0, 0);
    scene.add(this.leads);
    this.enabled = true;
    this.count = 0;
  }

  // a dog's ground, asked again only once it has moved a paw's length
  _ground(d) {
    const dx = d.x - d.gx, dz = d.z - d.gz;
    if (!(dx * dx + dz * dz < (d.follow?.active || d.inside ? .0001 : .04))) { d.gx = d.x; d.gz = d.z; d.gy = this.env.groundY ? this.env.groundY(d.x, d.z) : 0; }
    return d.gy;
  }

  _lead(n, ax, ay, az, bx, by, bz, slack, tint) {
    const P = this.lpos.array, C = this.lcol.array, base = n * (SEG + 1) * 4;
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1, px = -dz / L * LEAD_W, pz = dx / L * LEAD_W;
    _c.setHex(tint);
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG, x = ax + dx * t, z = az + dz * t;
      const y = ay + (by - ay) * t - slack * 4 * t * (1 - t);
      let o = (base + i * 2) * 3;                          // the strip seen from the side
      P[o] = x; P[o + 1] = y - LEAD_W; P[o + 2] = z; P[o + 3] = x; P[o + 4] = y + LEAD_W; P[o + 5] = z;
      o = (base + (SEG + 1) * 2 + i * 2) * 3;              // …and from above
      P[o] = x - px; P[o + 1] = y; P[o + 2] = z - pz; P[o + 3] = x + px; P[o + 4] = y; P[o + 5] = z + pz;
    }
    for (let i = base * 3, e = (base + (SEG + 1) * 4) * 3; i < e; i += 3) { C[i] = _c.r; C[i + 1] = _c.g; C[i + 2] = _c.b; }
  }

  _walkersDog(p) {
    if (p.dog) return p.dog;
    const d = makeDog(p.pid ^ 0x51d, DOG_BREEDS[p.breed] ?? DOG_BREEDS[2],
      {x:p.x,z:p.z,h:p.heading,side:p.leadSide ?? 1});
    d.id = p.pid; // numeric, garden IDs are region-qualified strings
    d.tint = p.propTint;
    d.lead = LEAD_TINTS[(p.pid >>> 5) % LEAD_TINTS.length];
    return p.dog = d;
  }

  ownerHit(p, by = p.by) {
    if (!this.enabled || p.prop!==PROP.DOG || this.fallen.has(p.pid) || (p.dead && p.dogSawDeath)) return;
    p.dogSawDeath = !!p.dead;
    // Unattributed/network injuries never implicate the local player.
    const target = by==='bullet' || by==='fist' || (by && by===this.env.playerCar?.())
      ? this.env.player : by && typeof by==='object' ? by : null;
    if (!target) return;
    const d = this.loose.get(p.pid) ?? this._walkersDog(p);
    this._ground(d);
    defend(d,target,this.now,this.env.choose);
    if (d.loose) this.loose.set(d.id,d);
  }

  trace(o,dir,max) {
    let object;
    for (const d of this.visible) {
      const t = dogRay(d,o,dir,max,this.now);
      if (t<max) { object = d; max = t; }
    }
    if (!object) return;
    const cover = dogCover(this.env.world,o,dir,max);
    return cover == null ? {object,distance:max} : {cover:true,distance:cover};
  }

  // Sample only nearby candidates. Use the same articulated back as the
  // visible dog, including sitting, lunging and the lift at a kerb.
  kickSpine(d) {
    // A detached dog or plot can disappear between two visual updates.
    if (d.loose && this.loose.get(d.id) !== d) return null;
    if (d.route && this.yards.get(d.id) !== d) return null;
    const r = rigs.get(d.breed), scale = PLAYER_SCALE*d.breed.size;
    root.makeRotationY(d.h).scale(_h.setScalar(scale)).setPosition(d.x,d.gy,d.z);
    dogPose(pose,root,r,d,this.now,(d.tint%157)*.041);
    const at = (i,y,z) => new THREE.Vector3(0,y,z).applyMatrix4(joint.fromArray(pose,i*16)).applyMatrix4(root);
    return { hip:at(JOINT.hip,r.y,r.rear), chest:at(JOINT.chest,r.y,r.front),
      neck:at(JOINT.neck,r.collarY,r.collarZ), head:at(JOINT.head,r.hy,r.hz),
      width:r.width*scale, cheek:r.cheek*scale };
  }

  kick(d, x, z) {
    if (!this.enabled || d.dead || !this.visible.includes(d)) return false;
    const distance = Math.hypot(d.x-x,d.z-z) || 1;
    d.recoil = { x:(d.x-x)/distance, z:(d.z-z)/distance, t:0, travel:0 };
    d.v = d.bark = d.bite = 0;
    const attack = d.incident ?? d;
    attack.windup = 0;
    attack.nextBite = this.now + 1.25;
    this.env.sound(d,'yelp');
    return true;
  }

  hit(d) {
    if (!this.visible.includes(d) || !collapse(d,this.env.sound)) return false;
    this.loose.delete(d.id);
    this.yards.delete(d.id);
    this.fallen.set(d.id,d);
    return true;
  }

  _draw(d) {
    if (this.visible.length >= DOG_MAX) return;
    this.visible.push(d);
    plantPaws(d,rigs.get(d.breed));
    return this.visuals.draw(d,this._ground(d),d.tint);
  }

  _people(dt, peds, focus) {
    let leads = 0;
    for (const p of peds) {
      if (p.prop !== PROP.DOG) continue;
      const body = this.fallen.get(p.pid);
      if (body) { p.dog = body; continue; }
      const loose = this.loose.get(p.pid);
      if (loose) {
        loose.owner = p;
        p.dog = loose;
        continue;
      }
      if (!near(p,focus)) { p.dog = null; continue; }
      const d = this._walkersDog(p);
      const down = p.state!=='walk' && p.state!=='board';
      _o.x = p.x; _o.z = p.z; _o.h = p.heading; _o.speed = down ? 0 : p.speed;
      _o.mode = down ? 'down' : 'walk';
      _o.side = p.leadSide ?? 1;
      let hy;
      if (p.hand) {
        p.hand.getWorldPosition(_h);
        _o.hx = _h.x; _o.hz = _h.z; hy = _h.y-.07*PLAYER_SCALE;
      } else {
        _o.hx = p.x; _o.hz = p.z; hy = (p.mesh?.position.y ?? 0)+.8;
      }
      stepSignals(d,dt);
      if (!stepRecoil(d,dt,this.env,_o)) stepDog(d,_o,dt);
      const collar = this._draw(d);
      if (collar && !down && p.state!=='board') {
        const {x,y,z} = collar;
        const span = Math.hypot(x-_o.hx,z-_o.hz,y-hy);
        const slack = Math.min(.13,Math.max(.015,(d.breed.lead*1.05-span)*.3))*(1-.8*d.taut);
        this._lead(leads++,_o.hx,hy,_o.hz,x,y,z,slack,d.lead);
      }
    }
    return leads;
  }

  _detached(dt, focus) {
    for (const [id,d] of this.loose) {
      const owner = d.owner;
      d.owner = null;
      stepSignals(d,dt);
      if (!stepRecoil(d,dt,this.env)) stepLoose(d,owner,dt,this.now,this.env);
      if (near(d,focus)) this._draw(d);
      else if (!d.incident && (!owner || !near(owner,focus))) {
        if (owner) owner.dog = null;
        d.loose = false;
      }
      if (!d.loose) this.loose.delete(id);
    }
    for (const d of this.fallen.values()) {
      if (d.fall<1) stepSignals(d,dt);
      if (near(d,focus)) this._draw(d);
    }
  }

  _gardens(dt, peds, focus) {
    const {player,forEachDogYard} = this.env;
    const walker = player && !player.gone && !this.env.playerCar?.() ? player : null;
    forEachDogYard?.(focus,FAR,yard=>{
      if (this.fallen.has(yard.id)) return;
      let d = this.yards.get(yard.id);
      // Reusing the same mounted plan across detail changes keeps the
      // encounter. A freshly streamed plot cannot inherit a pending bite.
      if (!d || d.route!==yard.points || (d.inside && d.lastSeen<this.now-dt-1e-6))
        this.yards.set(yard.id,d = yardDog(yard));
      d.lastSeen = this.now;
      if (d.gy == null) this._ground(d);
      stepSignals(d,dt);
      if (!stepRecoil(d,dt,this.env)) patrol(d,dt,this.now,this.env,peds,walker);
      this._draw(d);
    });
    for (const [id,d] of this.yards) {
      if (this.now-d.lastSeen > 80) this.yards.delete(id);
    }
  }

  update(dt,peds,focus) {
    this.now += dt;
    this.visible.length = 0;
    this.visuals.begin(dt);
    let leads = 0;
    if (this.enabled) {
      leads = this._people(dt,peds,focus);
      this._detached(dt,focus);
      this._gardens(dt,peds,focus);
    }
    this.visuals.end();
    this.count = this.visible.length;
    this.leads.visible = leads>0;
    this.leads.geometry.setDrawRange(0,leads*SEG*12);
    if (leads) { this.lpos.needsUpdate = true; this.lcol.needsUpdate = true; }
  }

  dispose() {
    this.visuals.dispose();
    this.scene.remove(this.leads);
    this.leads.geometry.dispose();
    this.leads.material.dispose();
    this.visible.length = 0;
    this.loose.clear(); this.yards.clear(); this.fallen.clear();
  }
}
