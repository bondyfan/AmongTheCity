import { walkStride } from './cat.js';

// size, sprint (m/s), stride (m), distance to a walker (m)
export const traits={
  cat:[1,5.6,1.18,4.7], squirrel:[.89,4.4,.51,5.6], hedgehog:[.94,1.42,.24,2.4],
  mouse:[.42,2.7,.18,3.8], rat:[.76,3.6,.33,4], lizard:[1,2.4,.22,2.9],
  snake:[1,1.62,.45,3.6], newt:[.68,.78,.13,1.9],
  butterfly:[1,2.2,.23,1.9], grasshopper:[1,1.68,.38,1.35],
};

export function carThreat(p,car) {
  if(!car || car.ghost || car.mesh?.visible===false || !(Math.abs(car.speed)>1)) return false;
  const y=car.y??car.mesh?.position?.y;
  if(Number.isFinite(y) && Math.abs(y-p.y)>2.5) return false;
  const r=Math.min(17,5+.52*Math.abs(car.speed));
  return (car.x-p.x)**2+(car.z-p.z)**2<r*r;
}

export function scare(a,x,z,radius) {
  if((x-a.x)**2+(z-a.z)**2>radius*radius) return;
  if(a.state==='down') a.state='climb';
  if(a.state==='forage' || a.state==='return' && a.at<=a.path.approach) {
    const {end,dx,dz,approach}=a.path;
    // Prefer a climbing route unless it runs directly through the threat.
    const ahead=(x-a.x)*dx+(z-a.z)*dz;
    const through=ahead>0 && ahead<approach-a.at && Math.abs((x-a.x)*dz-(z-a.z)*dx)<1;
    const reverse=through || end.type==='ground' && ahead>0;
    a.divert=reverse && !!a.path.back;
    a.target=reverse && (a.divert || a.at>.55)?0:a.path.d;
    a.state='flee';
  }
  a.alarm=2.3+2*a.seed;
}

function ground(path,s) {
  const h=path.heights,t=(h.length-1)*s/path.d;
  const i=Math.min(h.length-2,Math.max(0,Math.floor(t)));
  return h[i]+(h[i+1]-h[i])*(t-i);
}

function place(a,dt,time,speed) {
  const {path,kind,at,rig}=a,{dx,dz,d,end,approach}=path;
  const [size,run]=traits[kind];
  const k=at/d,dir=a.dir;
  let x=a.homeX+dx*at,z=a.homeZ+dz*at,y=ground(path,at);
  let tilt=0,energy=Math.min(1,speed/run*1.6),crouch=1,jump=0;
  a.floor=y;
  let yaw=path.yaw+(dir<0?Math.PI:0);
  if(a.height>0) {
    // At 90 degrees the feet face the bark. Trace the same stem back
    // down, keeping the belly toward the tree when reversing direction.
    // The collision radius includes a 15% root flare below the stem.
    const inward=.09+end.r*(1-1/1.15);
    x+=dx*inward+end.leanX*a.height;
    z+=dz*inward+end.leanZ*a.height;
    y+=a.height;
    tilt=dir*Math.PI/2-Math.atan(end.leanX*dx+end.leanZ*dz);
  } else if(at>approach) {
    const u=(at-approach)/(d-approach),base=ground(path,approach),seat=end.type==='bench';
    const landing=seat?end.top:ground(path,d);
    const lift=seat?.29:end.top+.29-(base+landing)*.5;
    y=base+(landing-base)*u+4*lift*u*(1-u);
    jump=Math.sin(Math.PI*u);
    tilt=dir*(1-2*u)*jump*1.12;
    crouch=1-.1*jump;
    if(seat && u===1 && a.state!=='return') yaw=end.yaw;
  } else if(a.state==='hide' && at===d && end.type!=='ground') {
    crouch=.65;
  }
  if(kind==='butterfly') {
    y+=.39+.14*Math.sin(5*time)+.1*Math.sin(7*k)+(a.alarm?.47:0);
    const side=.22*Math.sin(3*time);
    x-=side*dz;z+=side*dx;
  } else if(kind==='grasshopper' && speed>0) {
    const hop=Math.abs(Math.sin(k*4*Math.PI));
    y+=.14*hop;energy=hop;
  } else if(kind==='squirrel' && !a.height) {
    y+=.034*energy*Math.abs(Math.sin(a.phase));
  }
  a.x=x; a.y=y; a.z=z;
  const mesh=rig.mesh;
  const turn=Math.atan2(Math.sin(yaw-mesh.rotation.y),Math.cos(yaw-mesh.rotation.y));
  mesh.position.set(x,y,z);
  const maxTurn=dt*(a.gallop?16:5.8);
  const delta=kind==='cat'?Math.max(-maxTurn,Math.min(maxTurn,turn)):turn*Math.min(1,dt*22);
  mesh.rotation.set(0,a.height?yaw:mesh.rotation.y+delta,tilt,'YZX');
  mesh.scale.set(1,crouch,1).multiplyScalar(size*(.93+.15*a.seed));
  if(kind==='cat') {
    const target=a.turning?.72:Math.min(1,speed/.3);
    a.weight=(a.weight??0)+Math.max(-dt*6,Math.min(dt*9,target-(a.weight??0)));
    rig.pose(time,a.phase,a.weight,a.alarm?1:0,jump,a,ground);
  } else rig.pose(time,a.phase,energy,a.alarm?1:0,jump);
}

export function move(a,dt,clock) {
  const {path,kind}=a,{d,end,approach}=path;
  const [,run,stride]=traits[kind];
  a.alarm=Math.max(0,a.alarm-dt);
  const t=clock+a.seed*38;
  const cat=kind==='cat',from=a.at;
  if(cat) {
    a.turning=false;
    a.gallop=a.state==='flee';
  }
  let speed=0;
  if(a.state==='hide') {
    if(!a.alarm && (a.wait-=dt)<=0) {
      a.state=a.height?'down':'return';
      a.target=0;
    }
  } else if(a.state==='climb'||a.state==='down') {
    const up=a.state==='climb';
    a.dir=up?1:-1;
    speed=up?3.4:1.75;
    a.height=Math.max(0,Math.min(end.height,a.height+speed*a.dir*dt));
    if(up && a.height===end.height) {a.state='hide';a.wait=1.2;}
    if(!a.height) a.state='return';
  } else {
    if(a.state==='forage' && a.target===a.at && (a.wait-=dt)<=0) {
      const range=cat?Math.min(approach*.92,d*.62)*(1+.07*Math.sin(t)):
        Math.min(approach*.65,d*.35)*(1+.27*Math.sin(t));
      a.target=a.at>0?0:range;
      a.wait=1.4+1.1*Math.sin(1.3*t);
    }
    const diff=a.target-a.at;
    if(diff) {
      a.dir=Math.sign(diff);
      speed=run*(a.state==='flee'?1:a.state==='return'?.44:.21);
      if(cat) {
        const yaw=path.yaw+(a.dir<0?Math.PI:0);
        a.turning=Math.cos(yaw-a.rig.mesh.rotation.y)<.9999;
        if(!a.gallop) speed=Math.min(.59+.14*a.seed,(a.pace??0)+dt*2.8,Math.sqrt(4.6*Math.abs(diff)));
      }
      if(a.at>approach || a.at===approach && diff>0) {
        const height=end.type==='bench'?.29:end.top+.29-(ground(path,approach)+ground(path,d))*.5;
        speed=(d-approach)/Math.sqrt(8*height/9.81);
      }
      if(a.turning) speed=0;
      const step=Math.min(Math.abs(diff),speed*dt);
      a.at=step===Math.abs(diff)?a.target:a.at+a.dir*step;
    }
    if(a.at===a.target && a.state==='flee') {
      if(a.divert && path.back) {
        a.divert=false;
        a.homePath=path;
        a.path=path.back;
        a.target=a.path.d;
      } else {
        a.state=end.type==='tree' && a.at===d?'climb':'hide';
        a.wait=1+a.seed;
      }
    } else if(a.state==='return' && !a.at) {
      if(a.homePath) {a.path=a.homePath;a.homePath=null;}
      a.state='forage';a.wait=1;
    }
  }
  if(cat) {
    // Scale the walking cycle with the actual displacement of this
    // individual, including its last partial step and acceleration.
    const cycle=(a.gallop?stride:walkStride)*(.93+.15*a.seed);
    a.phase+=2*Math.PI*(a.turning?dt*1.95:Math.abs(a.at-from)/cycle);
    a.pace=speed;
  } else a.phase+=speed*dt*2*Math.PI/stride;
  place(a,dt,t,speed);
}
