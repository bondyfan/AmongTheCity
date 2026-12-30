import { Euler, Quaternion, Vector3, MathUtils } from 'three';

const {lerp, clamp, smoothstep} = MathUtils;
const euler = new Euler(), q = new Quaternion(), spine = new Quaternion(), cant = new Quaternion(), hips = new Vector3();
const joints = ['body','pelvis','torso','chest','head','armL','armR','elbowL','elbowR',
  'legL','legR','kneeL','kneeR','footL','footR'];

// Hips lead the turn. Bring the barrel across last, after clearing the edge.
export const openCover = c => c && (c.low || c.side) ? smoothstep(c.peek,0,.98) : 0;
export const tuckGun = c => c ? c.blend*(1-smoothstep(openCover(c),.52,.98)) : 0;

// The socket on a skinned hand still holds the previous rendered frame.
// Place the sight line from this tick's stance, behind the actual barrel.
export function coverOrigin(player) {
  const c = player.cover, k = openCover(c);
  const h = (player._cit?.headTop ?? 1.77)*(player.mesh?.scale.y ?? .9);
  const side = c.side*.55*k;
  const high = c.side ? h*.71 : h+.07;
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

// Applied after the walking joints, before the two weapon IK chains. The
// same invisible driver feeds both the citizen mesh and retargeted avatars.
export class CoverPose {
  phase = 0;
  time = 0;
  restore() {
    if (!this.active) return;
    for (const {bone,rotation} of this.saved) bone.quaternion.copy(rotation);
    this.parts.body.position.copy(this.position);
    this.active = false;
  }
  apply(player,dt,armed) {
    const body = player._cit, j = body?.parts, c = player.cover;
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

    const w = c.blend, peek = armed ? openCover(c) : 0;
    const lean = c.side*peek, rise = c.side ? 0 : peek;
    const scale = (-j.kneeL.position.y-j.footL.position.y)/.83;
    const stride = .78, pace = Math.min(1,Math.abs(c.move)*2);
    this.phase = (this.phase + Math.sign(c.move)*player.speed*dt/(stride*scale*body.group.scale.x) + 1)%1;
    this.time += dt;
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
