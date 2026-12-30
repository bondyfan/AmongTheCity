import { Euler, Quaternion, Vector3, MathUtils } from 'three';

const {lerp, clamp, smoothstep} = MathUtils;
const euler = new Euler(), q = new Quaternion(), spine = new Quaternion(), cant = new Quaternion(), hips = new Vector3();
const up = new Vector3(0,1,0);
const STRIDE = .64, STANCE_YAW = .4;
const joints = ['body','pelvis','torso','chest','head','armL','armR','elbowL','elbowR',
  'legL','legR','kneeL','kneeR','footL','footR'];

// Bring the barrel across last, after clearing the edge.
export const openCover = c => c && (c.low || c.side) ? smoothstep(c.peek,0,.98) : 0;
export const tuckGun = c => c ? c.blend*(1-smoothstep(openCover(c),.52,.98)) : 0;

// The socket on a skinned hand still holds the previous rendered frame.
// Place the sight line from this tick's stance, behind the actual barrel.
export function coverOrigin(player) {
  const c = player.cover, k = openCover(c);
  const h = (player._cit?.headTop ?? 1.77)*(player.mesh?.scale.y ?? .9);
  const side = c.side*.55*k;
  // Keep the gun near eye level above a car. A roof above the player's
  // reach still blocks the shot in foot-trace.
  let high = c.side ? h*.71 : h+.07;
  if (player._coverFace?.car) high = Math.min(high,Math.max(h-.085,1.575));
  return {x:player.pos.x + c.nz*side, z:player.pos.z - c.nx*side,
    y:player.y + lerp(h*(c.low ? .6 : .66),high,k)};
}

function turn(bone,x,y,z,w,order='YXZ') {
  bone.quaternion.slerp(q.setFromEuler(euler.set(x,y,z,order)),w);
}

// Solve for an ankle in the wall's frame. Yaw the knee out, rotate the
// bend plane towards the planted foot, then solve the two fixed lengths.
function plant(leg,knee,foot,side,phase,stride,load,x,z,drop,w) {
  const a = -knee.position.y, b = -foot.position.y;
  const scale = (a+b)/.83;
  const swing = Math.max(0, (phase-.54)/.46);
  const travel = .27 - phase + smoothstep(swing,0,1);
  const step = Math.sin(swing*Math.PI);
  const dx = (side*(.116+.044*load)+stride*travel)*scale - x;
  const dz = (.09 + side*.074 + step*.038)*scale - z;
  const down = a+b-drop-step*.065*scale*Math.min(1,stride*2);
  const toe = -side*(.38+.14*load);
  solveLeg(leg,knee,foot,dx,dz,down,toe,w);
}

function solveLeg(leg,knee,foot,dx,dz,down,toe,w) {
  const a = -knee.position.y, b = -foot.position.y;
  const lateral = dx*Math.cos(toe)-dz*Math.sin(toe);
  const front = -(dz*Math.cos(toe)+dx*Math.sin(toe));
  const d = clamp(Math.hypot(dx,dz,down),Math.abs(a-b)+.001,a+b-.001);
  const flex = Math.PI-Math.acos(clamp((a*a+b*b-d*d)/(2*a*b),-1,1));
  const pitch = Math.atan2(front,Math.hypot(down,lateral)) +
    Math.acos(clamp((a*a+d*d-b*b)/(2*a*d),-1,1));
  const roll = Math.atan2(lateral,down);
  turn(leg,pitch,toe,roll,w,'YZX');
  turn(knee,-flex,0,0,w);
  // Cancel both the bend and the lateral bank so the sole stays flat.
  turn(foot,flex-pitch,0,-roll,w,'XYZ');
}

// Pivot on the supporting leg, stepping first with the foot on the
// turning side. Sidesteps stay parallel to the car even half way around.
function pivotFoot(leg,knee,foot,side,phase,pose) {
  const {pace,scale,w,base,arc,k,x,z,drop,entry} = pose;
  const pivot = side*arc < 0 ? smoothstep(k,0,.73) : smoothstep(k,.27,1);
  const plant = side*entry > 0 ? smoothstep(w,0,.73) : smoothstep(w,.27,1);
  const swivel = clamp((pivot-k)*arc + (w-plant)*entry*(1-k),-.62,.62);
  // Knees can turn together but only one sole should lift at a time.
  const turnStep = clamp(2*k-(side*arc < 0 ? 0 : 1),0,1);
  const entryStep = clamp(2*w-(side*entry > 0 ? 0 : 1),0,1);
  const lift = Math.max(Math.sin(turnStep*Math.PI)*Math.min(1,Math.abs(arc)),
    Math.sin(entryStep*Math.PI)*Math.min(1,Math.abs(entry))*(1-k));
  const swing = smoothstep(phase,.53,1);
  const slide = STRIDE*pace*(.265-phase+swing);
  const step = Math.sin(Math.PI*swing)*pace;
  const width = side*lerp(.195+.05*pace,.145+.075*pace,k);
  const depth = -.116*(1-k) + side*.068;
  const tx = width*Math.cos(swivel) + depth*Math.sin(swivel) + slide*Math.cos(base);
  const tz = depth*Math.cos(swivel) - width*Math.sin(swivel) + slide*Math.sin(base);
  const down = -knee.position.y-foot.position.y-drop-(.074*lift+.065*step)*scale;
  const toe = .48*swivel-side*lerp(.27,.14,k)*w;
  // Solve the intermediate height too. Blending straight and bent leg
  // rotations alone drives the soles below the pavement during entry.
  solveLeg(leg,knee,foot,(tx*scale-leg.position.x-x)*w,(tz*scale-z)*w,down,toe,smoothstep(w,0,.2));
}

function carPose(j,player,c,face,armed,phase,breath,scale) {
  const pace = Math.min(1,Math.abs(c.move)*2);
  const beat = phase*Math.PI*2, shift = Math.sin(beat)*pace;
  const w = smoothstep(c.blend,0,1), k = openCover(c);
  const arc = face.turn-face.approach-STANCE_YAW*w;
  const base = face.approach+arc*k;
  const yaw = face.rest-player.heading;
  const wind = Math.sin(Math.PI*k)*clamp(arc/1.6,-1,1) -
    Math.sin(Math.PI*w)*clamp(face.entry/1.6,-1,1)*(1-k);
  const watch = face.look*(1-k);
  const load = .052*wind-.033*shift;
  const back = .215*(1-k);
  const drop = (lerp(.435,.023+.042*pace,k) + .015*pace*(1-k)*Math.cos(2*beat)+.004*breath)*scale;
  // The collision capsule stays put. Translate the hips back against the
  // door in the car's frame, not the camera's or the turning pelvis's.
  j.body.rotation.set(0,yaw+base,0);
  j.body.position.lerp(hips.set(load*scale,-drop,back*scale)
    .applyAxisAngle(up,yaw),w);
  const x = (load*Math.cos(base)-back*Math.sin(base))*scale;
  const z = (back*Math.cos(base)+load*Math.sin(base))*scale;
  const pose = {pace,scale,w,base,arc,k,x,z,drop:-j.body.position.y,entry:face.entry};
  pivotFoot(j.legL,j.kneeL,j.footL,-1,phase,pose);
  pivotFoot(j.legR,j.kneeR,j.footR,1,(phase+.5)%1,pose);

  // Lead with the eyes and shoulder. At full extension the two spine
  // rotations add back the .4 rad stance offset to line up with the sight.
  turn(j.pelvis,0,.06*watch-.055*shift,-.055*wind,w);
  turn(j.torso,.045*(1-k)-.12*Math.abs(wind),.14*watch+.19*k+.17*wind,-.06*wind-.035*c.move,w);
  turn(j.chest,(-.16+.012*breath)*(1-k),.18*watch+(STANCE_YAW-.19)*k+.23*wind,.035*c.move,w);
  turn(j.head,.12*(1-k),.68*watch+.36*wind,.04*shift,w);
  if (!armed) {
    turn(j.armL,.59-.13*shift,-.1,-.28,w);
    turn(j.elbowL,.99+.08*shift,0,.12,w);
    turn(j.armR,.31+.1*shift,.13,.31,w);
    turn(j.elbowR,1.89-.12*shift,0,-.34,w);
    player._cit.fist?.(.38);
  }
}

// Applied after the walking joints, before the two weapon IK chains. The
// same invisible driver feeds both the citizen mesh and retargeted avatars.
export class CoverPose {
  phase = 0;
  time = 0;
  // An armed walker stays on the procedural rig. Ease back to the walking
  // pose without keeping the car, the shot buffer or the movement lock.
  release(player,dt,input,pressed) {
    const r = this.exit;
    r.blend -= dt*4;
    if (!player.grounded || player._cit?.parts !== this.parts || player.vault ||
        pressed || input.attackHeld || input.mouse.right || r.blend <= 0) {
      this.exit = null;
      return;
    }
    const delta = player.heading - r.rest - r.turn;
    r.turn += Math.atan2(Math.sin(delta),Math.cos(delta));
    r.approach = r.turn*(1-smoothstep(r.blend,0,1));
    r.move *= Math.exp(-dt*15);
    this.apply(player,dt,true);
  }
  restore() {
    if (!this.active) return;
    for (const {bone,rotation} of this.saved) bone.quaternion.copy(rotation);
    this.parts.body.position.copy(this.position);
    this.active = false;
  }
  apply(player,dt,armed) {
    const c = player.cover ?? this.exit, face = player._coverFace ?? this.exit;
    const body = player._cit, j = body?.parts;
    if (!j?.legL || !c?.blend) return;
    if (this.parts !== j) {
      this.parts = j;
      this.saved = joints.map(name=>({bone:j[name], rotation:new Quaternion()}));
      this.position = new Vector3();
    }
    this.active = true;
    this.position.copy(j.body.position);
    for (const {bone,rotation} of this.saved) rotation.copy(bone.quaternion);
    if (body.human) body.state.kind = 'proc';

    this.time += dt;
    const scale = (-j.kneeL.position.y-j.footL.position.y)/.83;
    if (face?.car || c === this.exit) {
      if (face.car) {
        if (this.stance !== c) { this.stance = c; this.phase = 0; }
        const along = (player.pos.x-face.x)*c.nz - (player.pos.z-face.z)*c.nx;
        this.phase = (this.phase - along/(STRIDE*scale*body.group.scale.x) + 1)%1;
        if (armed) {
          const r = this.exit ??= {};
          r.rest = face.rest;
          r.entry = r.turn = face.turn;
          r.look = face.look;
          r.low = true;
          r.move = c.move;
          r.blend = c.blend;
          r.peek = c.peek;
        } else this.exit = null;
      }
      carPose(j,player,c,face,armed,this.phase,Math.sin(this.time*2.7),scale);
      return;
    }

    this.exit = null;
    const w = c.blend, peek = armed ? openCover(c) : 0;
    const lean = c.side*peek, rise = c.side ? 0 : peek;
    const stride = .78, pace = Math.min(1,Math.abs(c.move)*2);
    this.phase = (this.phase + Math.sign(c.move)*player.speed*dt/(stride*scale*body.group.scale.x) + 1)%1;
    const beat = this.phase*Math.PI*2;
    const shift = Math.sin(beat)*pace, breath = Math.sin(this.time*2.7);
    const x = .268*lean - .032*shift*scale;
    const z = (.115-.085*peek)*scale;
    const drop = (lerp(c.low ? .435 : .34,.16,peek)-.145*rise
      + .018*pace*Math.cos(2*beat)+.004*breath)*scale;
    const angle = Math.atan2(c.nx,c.nz)-player.heading;
    const yaw = Math.atan2(Math.sin(angle),Math.cos(angle));
    turn(j.body,0,yaw,0,w);
    j.body.position.lerp(hips.set(x,-drop,z).applyQuaternion(j.body.quaternion),w);
    plant(j.legL,j.kneeL,j.footL,-1,this.phase,stride*pace,-lean,x,z,drop,w);
    plant(j.legR,j.kneeR,j.footR,1,(this.phase+.5)%1,stride*pace,lean,x,z,drop,w);
    turn(j.pelvis,0,.09*(1-peek)-.07*shift,-.07*lean,w);
    turn(j.torso,-.34+.31*peek,.14*(1-peek),-.58*lean-.04*c.move,w);

    // Unwind the shoulders to the camera as the eyes clear the corner.
    // The feet keep their contact direction even if the player pans.
    spine.multiplyQuaternions(j.body.quaternion,j.torso.quaternion);
    q.setFromEuler(euler.set(-.12+.01*breath,.26+.04*shift,0,'YXZ'));
    q.slerp(spine.invert().multiply(cant.setFromEuler(euler.set(0,0,-.32*lean))),peek);
    j.chest.quaternion.slerp(q,w);
    if (!armed) {
      turn(j.head,.29,-.35-.34*c.move,.03*shift,w);
      turn(j.armL,.28-.09*shift,-.22,-.24,w);
      turn(j.elbowL,1.42,0,.22,w);
      turn(j.armR,.05+.08*shift,.19,.28,w);
      turn(j.elbowR,1.12,0,-.36,w);
    }
  }
}
