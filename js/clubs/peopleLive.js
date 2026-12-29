import { MOBILE } from '../mobile.js';
import { untrackBody } from '../peopleshadows.js';
import { castShadows } from './hall.js';
import { push } from './plan.js';
import { palette } from './palette.js';
import { poseGuest } from './dance.js';
import { tumblers } from './peopleDrinks.js';

const {abs,min,max,hypot,sin,cos}=Math;
const near=MOBILE?5:7.3;

// Only the few people close to the walker negotiate space. Resolve a small
// circle around them against neighbours and the room, never player physics.
function clearPath(plan,nearby,listener,dt) {
  const recover=1-Math.exp(-dt*5.5);
  for(const a of nearby) {
    a.u+=(a.homeU-a.u)*recover;
    a.v+=(a.homeV-a.v)*recover;
  }
  for(let n=0;n<3;n++)for(let i=0;i<nearby.length;i++) {
    const a=nearby[i];
    for(let k=0;k<i;k++) {
      const b=nearby[k],dx=a.u-b.u,dz=a.v-b.v,d2=dx*dx+dz*dz;
      if(d2>=.56*.56)continue;
      const f=.28/Math.sqrt(max(.00001,d2))-.5;
      a.u+=dx*f;a.v+=dz*f;b.u-=dx*f;b.v-=dz*f;
    }
    const du=a.u-listener.u,dv=a.v-listener.v,d=hypot(du,dv);
    if(d<.86) {
      // A small turn biases a head-on encounter to one side.
      const k=(.86-d)/max(.001,d),s=(a.seed&1?.23:-.23);
      a.u+=(du+s*dv)*k;a.v+=(dv-s*du)*k;
      if(d<.001)a.u+=Math.sign(s)*.86;
    }
    if(abs(a.u-a.homeU)+abs(a.v-a.homeV)<.001)continue;
    if(plan.entrance) {
      const {u:door,gap,edge=Infinity,depth=Infinity}=plan.entrance;
      const s=Math.sign(a.homeU-door);
      a.u=door+s*min(edge,max(gap,s*(a.u-door)));
      a.v=max(-depth,min(-.91,a.v));
    } else {
      push(plan.blocks,a,.34,0,1.8);
      const stair=plan.well;
      if(!stair)continue;
      const x=a.u-stair.u,z=a.v-stair.v,r=hypot(x,z);
      if(r<stair.outer+.45) {
        const f=(stair.outer+.45)/max(.001,r);
        a.u=stair.u+x*f;a.v=stair.v+z*f;
      }
    }
  }
}

function prepare(a,plan,count) {
  const c=a.c,mesh=c.parts.cluster;
  a.homeU=a.u;a.homeV=a.v;
  a.movable=a.role==='dance'||a.role==='talk'||a.role==='watch';
  // Zero blend gives the neutral procedural base. Keep it for the lifetime
  // of this rig so a recorded idle cannot reset a hand, hip or ankle.
  if(!a.travel)c.sitPose(a.role==='sit'?1:0,0,true);
  if(!plan.entrance&&!plan.openAir?.(a)) {
    untrackBody(mesh);
    mesh.castShadow=false;
  }
  if(c.human) {
    if(c.avatar?.meta?.hg)mesh.hgAudience=count;
    // The full and reduced surfaces share skin indices and UVs. Keep the
    // same skeleton, individual lighting and pose on both. The normal far
    // animation atlas only knows standing, walking and sitting.
    const draw=mesh.onBeforeRender;
    mesh.onBeforeRender=function(renderer,scene,camera) {
      if(!a.dirty)return;
      draw.call(this,renderer,scene,camera);
      a.dirty=false;
    };
  }
}

function animate(a,t,beat,pulse,du,dv,d) {
  const {c}=a,av=c.avatar;
  const far=d>(a.far?near:near+1.25);
  if(far!==a.far) {
    if(av?.farGeometry) {
      // The WebGPU crowd chooses its surface from the camera, not from
      // the listener. Never replace that surface between two pose ticks.
      if(!c.parts.cluster.hgDetail)c.parts.cluster.geometry=far?av.farGeometry:av.geometry;
    }
    else if(!c.human)c.setLod(far?'far':'near');
    a.far=far;
    a.tick=null;
  }
  const fps=d>18?12:d>12?20:30;
  const tick=Math.floor(t*fps+a.phase);
  if(far && tick===a.tick)return;
  a.tick=tick;
  if(a.travel) {
    const cycle=t*.42+a.phase;
    c.walk(3.28*(1-cos(cycle)),.66,0,.86*abs(sin(cycle)));
    c.parts.head.rotation.y+=.21*cos(cycle)+.18;
  } else poseGuest(a,t,beat,pulse,du,dv,d);
  a.dirty=true;
}

export function liveCrowd(root,p,plan,dress) {
  const people=[],nearby=[],queue=plan.guests.slice();
  const shadows=castShadows(root,queue.length);
  let last,drinks;
  return {
    people,shadows,
    step(t,beat,pulse,listener) {
      // Warm the space the visitor enters first, even on a terrace.
      if(!people.length) {
        const score=a=>a.role==='dj'?-1:(a.u-listener.u)**2+(a.v-listener.v)**2;
        queue.sort((a,b)=>score(a)-score(b));
      }
      const limit=MOBILE?3:5;
      for(let n=0;n<limit&&people.length<queue.length;n++) {
        const i=people.length,a=dress(queue[i],i);
        prepare(a,plan,queue.length);
        if(a.drink)a.glass=(drinks??=tumblers()).give(a.c);
        people.push(a);
        root.parent.add(a.c.group);
      }
      const dt=last==null?.1:max(0,t-last);
      last=t;
      nearby.length=0;
      for(const a of people)if(a.movable) {
        if((a.homeU-listener.u)**2+(a.homeV-listener.v)**2<4.84)nearby.push(a);
        else {a.u=a.homeU;a.v=a.homeV;}
      }
      clearPath(plan,nearby,listener,dt);
      shadows.reset();
      for(const a of people) {
        if(a.travel) {
          const cycle=t*.42+a.phase;
          a.v=a.homeV+.5*a.travel*(1-cos(cycle));
          a.h=Math.PI*(.5+.5*Math.tanh(6*sin(cycle)));
          const sep=a.u-listener.u;
          a.u=a.homeU+Math.sign(a.homeU)*.15*max(0,1-abs(a.v-listener.v))*max(0,1-abs(sep));
        }
        const {c,u,v,role,mat}=a;
        const du=u-listener.u,dv=v-listener.v,d=hypot(du,dv);
        c.group.visible=d>.29 && (!plan.visible || plan.visible(a,listener));
        if(!c.group.visible)continue;
        if(a.glass)a.glass.visible=d<10;
        animate(a,t,beat,pulse,du,dv,d);
        const {x,z}=p.at(u,v);
        const moved=plan.entrance && (u!==a.homeU||v!==a.homeV);
        const y=moved&&plan.streetY?plan.streetY(u,v):a.y;
        c.group.position.set(x,root.position.y+y,z);
        c.group.rotation.y=p.angle+a.h;
        // Outside, the shared citizen shadow follows the measured slope.
        if(!plan.entrance&&role!=='sit'&&role!=='dj')shadows.add(u,v,role==='dance');
        mat.map=a.source.map;
        const k=.74+.24*pulse+.12*sin(t+u)*cos(v);
        if(plan.entrance || role==='staff' || a.order)mat.emissive.setRGB(1,.52,.33);
        else if(role==='dj')mat.emissive.setRGB(2.4,1.45,.84);
        else {
          const {left,right}=palette(p);
          const m=.5+.38*sin(t*.9+u*.44+v*.49);
          mat.emissive.setRGB(k*(.1+left[0]*(1-m)+right[0]*m),
            k*(.09+left[1]*(1-m)+right[1]*m),k*(.12+left[2]*(1-m)+right[2]*m));
        }
      }
    },
    hide() {
      shadows.reset();
      for(const a of people)a.c.group.visible=false;
    },
    dispose() {
      shadows.dispose();
      drinks?.dispose();
      for(const {c,mat} of people){mat.dispose();c.dispose();}
      people.length=nearby.length=0;
    },
  };
}
