// The behaviour drives the rhythm. Resolve the actual paw contacts once
// per simulation step so the renderer and hit test see identical poses.
import { PLAYER_SCALE } from './config.js';

const TAU=2*Math.PI;
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const smooth=x=>x*x*(3-2*x);
const angle=x=>Math.atan2(Math.sin(x),Math.cos(x));

export function gaitStep(d,dt,travel) {
  if (dt<=0) return;
  const g=d.gait ??= {heading:d.h,speed:0,turn:0,drive:0,run:0,walk:1,effort:0,look:0};
  const scale=PLAYER_SCALE*d.breed.size;
  const speed=travel/dt, turn=angle(d.h-g.heading)/dt;
  g.heading=d.h;
  const k=1-Math.exp(-dt*12);
  g.drive+=(clamp((speed-g.speed)/dt/11,-1,1)-g.drive)*k;
  g.speed=speed;
  g.turn+=(clamp(turn,-7,7)-g.turn)*k;
  const dx=d.x-(g.x ?? d.x), dz=d.z-(g.z ?? d.z);
  g.x=d.x; g.z=d.z;
  g.side=clamp((dx*Math.cos(d.h)-dz*Math.sin(d.h))/(scale*dt),-3,3);
  // Shorter legs take shorter steps. A pivot also needs stepping feet.
  const length=scale*(.44+.56*d.breed.leg);
  const pace=Math.hypot(speed/length,.28*turn);
  const rate=Math.min(5.5,1.04+.56*pace);
  const moving=clamp(pace/.42,0,1);
  g.rate=rate;
  g.dt=dt;
  g.walk+=(clamp((2.2-pace)/1.35,0,1)-g.walk)*k;
  g.run+=(smooth(clamp((pace-3)/2.3,0,1))-g.run)*k;
  g.effort+=(clamp(speed/4,0,1)-g.effort)*(1-Math.exp(-dt*(speed/4>g.effort ? 4 : 1.4)));
  g.advance=dt*rate*moving;
  d.phase=(d.phase+TAU*g.advance)%TAU;
  d.reach+=(clamp(pace*.37,0,1)-d.reach)*(1-Math.exp(-dt*19));
  const target=d.inside || d.follow?.active ? d.watchX : null;
  const look=target==null ? 0 : angle(Math.atan2(d.x-target,d.z-d.watchZ)-d.h);
  g.look+=(clamp(look,-1.06,1.06)-g.look)*(1-Math.exp(-dt*18));
}

function pawState() {
  return {x:0,z:0,lift:0,swing:0,roll:0};
}

export function plantPaws(d,rig) {
  const g=d.gait;
  if (!g || d.dead) return;
  const scale=PLAYER_SCALE*d.breed.size, s=Math.sin(d.h), c=Math.cos(d.h);
  const feet=g.feet ??= Array.from({length:4},pawState);
  const step=g.speed/(scale*g.rate), leg=d.breed.leg;
  const duty=Math.max(.16,Math.min(.46+.17*g.walk-.22*g.run,.4*leg/Math.max(.01,step)));
  const cycle=d.phase/TAU;
  for (let i=0;i<4;i++) {
    const p=feet[i], hind=i>=2, left=!(i%2);
    const x=(left ? -1 : 1)*rig.width*(hind ? .57 : .63);
    const z=hind ? rig.rear+.014 : rig.front-.02;
    // Four-beat walk, diagonal trot, then trailing and leading feet on
    // either side of the airborne phase of a gallop.
    const lag=(left ? 0 : .5-.36*g.run)+(hind ? .5+.21*g.walk : 0);
    // A gait change must not reverse a foot or hold it under the body
    // while the other feet are already galloping.
    const delta=g.advance*.32;
    p.lag=p.lag==null ? lag : p.lag+clamp(lag-p.lag,-delta,delta);
    const phase=(cycle+2-p.lag)%1;
    let u=clamp((phase-duty)/(1-duty),0,1);
    const planted=p.wx!=null;
    let dx=planted ? ((p.wx-d.x)*c-(p.wz-d.z)*s)/scale-x : 0;
    let dz=planted ? ((p.wz-d.z)*c+(p.wx-d.x)*s)/scale-z : 0;
    const reach=.255*leg;
    if (g.advance>.001) {
      // Retain a world-space toe through support. In flight, bring it
      // forward in a bent arc, decelerating into the next ground contact.
      const support=duty/(2*g.rate);
      const sideSpeed=z*g.turn+g.side;
      const tx=clamp(sideSpeed*support,-.068,.068);
      const tz=clamp(-step*duty*.5-x*g.turn*support,-reach,reach);
      // A sharp turn shortens the outside leg's support. Release before
      // the hip pulls that paw across the grass, then rejoin at touchdown.
      if (phase<p.phase) p.release=null;
      if (p.release==null && !u && (Math.abs(dx)>.09 || Math.abs(dz)>reach))
        p.release=Math.max(0,phase-g.advance);
      if (p.release!=null) u=(phase-p.release)/(1-p.release);
      p.phase=phase;
      if (u>0 || p.swing>0 && p.lift>.001) {
        const a=p.swing, b=u || 1;
        const w=clamp((smooth(b)-smooth(a))/Math.max(.00001,1-smooth(a)),0,1);
        const ahead=(1-b)/g.rate*(1-(p.release ?? duty));
        dx+=(tx+clamp(sideSpeed*ahead,-.07,.07)-dx)*w;
        dz+=(tz-step*g.rate*ahead-dz)*w;
      }
      p.swing=u;
      const arc=Math.sin(Math.PI*u);
      p.lift=leg*(.044+.104*d.reach)*arc*Math.sqrt(arc);
      p.roll=arc*arc*(.26+.23*d.reach)*(1-u);
    } else {
      // Finish the last airborne step without dragging planted feet
      // to a symmetrical rest pose on braking.
      if (p.lift>.001) {
        const land=Math.min(1,g.dt*14);
        dx*=1-land; dz*=1-land;
      }
      p.lift=Math.max(0,p.lift-g.dt*1.25);
      p.roll*=Math.max(0,1-g.dt*15);
      p.swing=0;
      p.release=null;
    }
    p.x=clamp(dx,-.097,.097);
    p.z=clamp(dz,-reach,reach);
    p.wx=d.x+((x+p.x)*c+(z+p.z)*s)*scale;
    p.wz=d.z+((z+p.z)*c-(x+p.x)*s)*scale;
  }
}
