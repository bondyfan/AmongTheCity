import { Quaternion, Vector3 } from 'three';
import { clamp, ease, mix, tau } from './studio.js';

// Each shoe owns a sequence of footprints in the flat. Only the swinging
// foot interpolates. Sampling a late frame needs no previous simulation.
function shoe(c, side, count, mark) {
  const J = c.parts, s = c.group.scale.x;
  const leg = J['leg'+side], knee = J['knee'+side], ankle = J['foot'+side];
  const a = knee.position.length(), b = ankle.position.length();
  const offset = leg.position.x * s, parity = side === 'R' ? 0 : 1;
  const prints = [];
  for (let k = parity - 2; k < count; k += 2) {
    const p = mark(clamp((k+1)/(count-1)));
    p.x += offset * Math.cos(p.yaw);
    p.z -= offset * Math.sin(p.yaw);
    prints.push(p);
  }
  const foot = new Vector3(), q = new Quaternion();
  let turn, pitch;
  function plant(step) {
    const i = Math.max(0, Math.min(prints.length-2, Math.floor((step-parity)/2)));
    const prev = prints[i], next = prints[i+1];
    const u = clamp(step-parity-2*i), k = ease(u,0,1);
    const up = Math.sin(Math.PI*u) ** 2;
    foot.set(mix(prev.x,next.x,k),mix(prev.y,next.y,k)+.078*up,mix(prev.z,next.z,k));
    foot.sub(c.group.position).applyQuaternion(q.copy(c.group.quaternion).invert()).divideScalar(s);
    foot.x -= leg.position.x + J.body.position.x;
    turn = mix(prev.yaw,next.yaw,k) - c.group.rotation.y;
    pitch = -.25*Math.sin(tau*u)*up;
    return foot.y + Math.sqrt(Math.max(0,(a+b)**2-foot.x**2-foot.z**2)) - a - b;
  }
  function bend() {
    const drop = a+b+J.body.position.y-foot.y;
    const down = Math.hypot(drop,foot.x);
    const length = Math.min(a+b,Math.hypot(down,foot.z));
    const flex = Math.acos(Math.max(-1,Math.min(1,(length*length-a*a-b*b)/(2*a*b))));
    const lift = Math.atan2(-foot.z,down)+Math.atan2(b*Math.sin(flex),a+b*Math.cos(flex));
    leg.rotation.set(lift,0,Math.atan2(foot.x,drop),'ZXY');
    knee.rotation.set(-flex,0,0);
    ankle.rotation.set(pitch,turn,0,'YXZ');
    ankle.quaternion.premultiply(q.copy(leg.quaternion).multiply(knee.quaternion).invert());
  }
  return {plant,bend};
}

export function walkToTable(c, boy, table, reduced) {
  const J = c.parts, body = c.group;
  const start = boy ? 2.71 : 3.48, end = boy ? 4.93 : 6.18;
  const count = boy ? 5 : 8;
  const x = table.x + (boy ? -.874 : .236), z = table.z + (boy ? .059 : .578);
  const fromX = boy ? -.228 : -.695, fromZ = boy ? -1.32 : -.55;
  const forward = -Math.atan2(x-fromX,fromZ-z);
  function mark(p) {
    // Keep the younger child in the passage behind her brother. Curve
    // around the table corner, then turn the shoes towards the plates.
    const px = mix(fromX,x,p);
    const pz = mix(fromZ,z,p)+(boy ? 0 : .118*Math.sin(p*Math.PI));
    const rug = ease(px,table.edge-.05,table.edge+.064)*ease(-pz,.96,1.08);
    return {x:px,y:.017+.045*rug,z:pz,
      yaw:mix(forward,boy ? -1.52 : -.245,ease(p,.58,1))};
  }
  const left = shoe(c,'L',count,mark), right = shoe(c,'R',count,mark);
  return (t,lean)=>{
    const u = clamp((t-start)/(end-start));
    const step = count*(u-.042*Math.sin(u*tau));
    const advance = step<1 ? .5*step*step :
      step>count-1 ? count-1-.5*(count-step)**2 : step-.5;
    const {x,y,z,yaw} = mark(advance/(count-1));
    body.position.set(x,y,z);
    body.rotation.y = yaw;
    const speed = ease(u,0,.24)*(1-ease(u,.76,1));
    const swing = Math.sin(step*Math.PI)*speed;
    J.body.position.x = -.019*swing*(reduced ? .55 : 1);
    const settle = -.011 - speed*(.016+.011*Math.cos(step*tau)) - .073*lean;
    J.body.position.y = Math.min(settle,left.plant(step),right.plant(step));
    left.bend();
    right.bend();
    J.armL.rotation.set(.37*swing-.16*speed,0,-.082);
    J.armR.rotation.set(-.37*swing-.16*speed,0,.082);
    J.elbowL.rotation.x=.21+.44*speed;
    J.elbowR.rotation.x=.19+.48*speed;
    return {speed,swing,arrive:ease(t,end-.53,end+.06)};
  };
}
