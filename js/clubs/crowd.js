import { palette } from './palette.js';
import { castShadows } from './hall.js';
import { makeCitizen } from '../citizen.js';
import { PLAYER_SCALE } from '../config.js';
import { BAR, DUPLEX, clamp } from './plan.js';
import { duplexCrowd } from './duplex/peopleLive.js';

const {sin,cos,PI}=Math;
const cast=['fp02','m06','f04','m12','f15','m08','f01','m04','f11','m11','f13','bm02','f03',
  'm01','bf03','f09','m20','f05','m07','f14','m03','bf02','bm01','m10','m13','m14'];

function guests(p,plan) {
  const list=[];
  const place=(role,u,v,h=0,y=0)=>list.push({role,u,v,y,h});
  const bar=p===BAR;
  // Face a partner, the decks, or into a loose circle. Keep the centre
  // aisle free all the way from the street to the front of the stage.
  const dancers=bar?[
    [-1,17.1,-2.5],[-1.88,17.9,1.08],[1.45,17.6,2.4],[2.5,18.3,-1.23],
    [-2.7,19.5,-2.4],[-1.53,20,1.3],[-.83,19.2,2.6],[1.05,19.7,-1.8],
    [2.4,19.96,1.4],[3.6,19.25,2.8],[-1,21.82,-2.9],[-2.3,21.4,-2.3],
    [1.32,22,2.3],[2.5,22.7,.98],[3.82,21.6,1.95],[-3.29,22.6,-2.65],
  ]:[
    [-1.22,10.6,-2.9],[.97,10.55,2.55],[-2.4,11.6,-2.57],[-.82,12.1,2.6],
    [1.3,12,-2.95],[2.8,12.7,2.42],[-3.5,13.43,-2.74],[-1.96,13.3,-2.5],
    [-.86,14.1,-2.84],[1.12,13.88,3.01],[2.54,14.4,2.7],[3.77,14.04,2.49],
    [-2.06,15.55,-2.93],[-.75,16.18,-3],[.78,15.69,3.05],[2.09,16.34,2.7],
  ];
  for (const [u,v,h] of dancers) place('dance',bar?u:u*.79,v,h);
  place('dj',0,p.end-.55,0,bar?0:.72);
  for(const {sign:s,v,u} of plan.bars) {
    place('staff',u+1.02*s,v,s*PI/2);
    for(const offset of [-1.7,-.45,1.46])
      place('talk',u-(bar?.87:.944)*s,v+offset,-s*PI/2+offset*.19);
  }
  for(const {sign:s,u,v} of plan.seats) {
    place('sit',u-s*.18,v-.64,s*PI/2+s*.72,-.31);
    place('sit',u-s*.18,v+.64,s*PI/2-s*.72,-.31);
  }
  place('walk',bar?2.54:-.77,bar?9.25:5.1,PI);
  if(bar) {
    place('talk',-2.95,12.3,-2.61);
    place('talk',-2.24,13.4,.74);
  } else {
    place('talk',-1.337,2.79,1.78);
    place('talk',-2.454,2.618,-1.936);
  }
  return list;
}

function dress(g,i,bar) {
  const avatar=g.avatar??cast[(i+(bar?0:7))%cast.length];
  const seed=g.seed??(Math.imul(i+(bar?61:38),2654435761)>>>0);
  const c=makeCitizen({seed,avatar,indoors:true,archetype:avatar.includes('f')?'f30':'m30',
    height:g.height??1.64+.21*((seed%71)/70)}, {faceDetail:true});
  c.group.scale.setScalar(PLAYER_SCALE);
  c.group.name='club-'+g.role;
  const mesh=c.parts.cluster;
  // Keep the high resolution wardrobe texture, but give each person the
  // coloured stage wash, including when daytime sunlight is above the cellar.
  const source=mesh.material, mat=mesh.material=source.clone();
  mat.customProgramCacheKey=()=> 'dance-floor-'+source.type;
  mat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float edge = 1.0 - clamp(dot(normal,normalize(vViewPosition)),0.0,1.0);
      vec3 wash = totalEmissiveRadiance;
      outgoingLight = min(outgoingLight*.081, diffuseColor.rgb*.068)
        + diffuseColor.rgb*wash*(.15+.117*normal.y+.07*normal.x)
        + wash*pow(edge,3.)*.126;
      #ifdef TONE_MAPPING
        outgoingLight /= max(1., toneMappingExposure*1.22);
      #endif
      #include <opaque_fragment>`);
  };
  return {phase:(seed%913)/913*PI*2,style:i%5,...g,c,source,mat,seed};
}

export function dance(j,q,b,style,pulse) {
  const half=b*.5+q, beat=b+.43*sin(q), lift=.5+.5*sin(beat), step=sin(half);
  const energy=1+.1*pulse;
  // Weight transfers onto the extended leg as the other heel comes up.
  const bend=.14+lift*(style===1?.36:.24);
  j.body.position.x+=.103*step;
  j.body.position.y-=.82*(1-cos(bend));
  j.torso.rotation.set(-.06-.1*lift,.24*cos(half),.15*step);
  j.head.rotation.set(.11*cos(beat),-.18*sin(half),-.085*step);
  for(const side of ['L','R']) {
    const s=side==='L'?-1:1;
    const free=Math.max(0,-s*step);
    j['leg'+side].rotation.set(bend+.18*free,.12*s,.13*s-.08*step);
    j['knee'+side].rotation.x=-2*bend-.16*free;
    const foot=j['foot'+side];
    if(foot) foot.rotation.x=bend;
    const arm=j['arm'+side], elbow=j['elbow'+side];
    const wave=sin(beat+s*.6), chorus=clamp(2.5*sin(half*.24+q));
    let up=.16+.18*wave, wide=.25, fold=.85+.25*wave;
    if(style===0) { up+=chorus*(s>0?2.55:1.83); wide+=.2*step*s; }
    if(style===1) { up+=.55+.47*step*s; fold=1.25-.4*step*s; }
    if(style===2) { wide+=.58+.29*wave; fold+=.67; up+=.12; }
    if(style===3) { up+=s>0?1.95+.56*wave:.16; wide+=.24; }
    if(style===4) { up+=.55+chorus*1.7; wide+=.6-.42*chorus; fold=.42+.35*wave; }
    arm.rotation.set(up*energy,.18*s*step,s*wide);
    elbow.rotation.x=fold;
  }
}

export function crowd(root,p,plan) {
  if(p.label===DUPLEX.label && plan.guests)return duplexCrowd(root,p,plan,dress);
  const bar=p===BAR, people=[], queue=plan.guests??guests(p,plan);
  const shadows=castShadows(root,queue.length);
  const {left,right}=palette(p);
  return {
    people,shadows,
    step(t,beat,pulse,listener) {
      // Amortise rig setup and texture requests at the entrance.
      for(let n=0;n<2 && people.length<queue.length;n++) {
        const i=people.length, a=dress(queue[i],i,bar);
        people.push(a);
        // The shared contact-shadow pass expects world-space citizens.
        root.parent.add(a.c.group);
      }
      shadows.reset();
      for(const a of people) {
        const {c,phase:q,role,mat}=a, j=c.parts;
        let {u,v,h}=a;
        if((bar && listener.v<1) || (!plan.guests && listener.v<p.gate && v>p.gate &&
            Math.abs(u+(listener.u-u)*(v-p.gate)/(v-listener.v))>2.12)) {
          c.group.visible=false;
          continue;
        }
        const slow=t*.83+q;
        if(role==='walk') {
          const cycle=t*.42+q;
          v+=2.05*(1-cos(cycle));
          h=PI*(.5+.5*Math.tanh(6*sin(cycle)));
          c.walk(3.28*(1-cos(cycle)),.66,0,.86*Math.abs(sin(cycle)));
          // Own the pose on the raised slab. An unposed gait samples
          // pavement through this floor and can sink to the knees.
          if(!bar) {
            j.head.rotation.y+=.21*cos(cycle)+.18;
            j.head.rotation.x+=.097+.048*sin(slow);
          }
        } else if(role==='sit') {
          c.sitPose(1,0);
          j.head.rotation.y=.36*sin(slow);
          j.torso.rotation.x=-.1+.06*sin(slow);
        } else {
          c.walk(0,0,0,0);
          if(role==='dance') {
            dance(j,q,beat,a.style,pulse);
            h+=.2*sin(beat*.27+q);
          } else {
            const work=role==='staff' || role==='dj';
            const reach=.5+.5*sin(slow*1.68);
            if(role==='staff') v+=1.38*sin(slow*.6);
            j.head.rotation.set(work?-.18:.07*cos(slow*3),.4*sin(slow),0);
            const counterGuest=!bar&&role==='talk'&&v>p.gate;
            j.armR.rotation.x=work?.75+.29*reach:counterGuest?.1+.086*reach:.14+.33*reach;
            j.elbowR.rotation.x=work?.4+.26*reach:counterGuest?1.53+.48*reach:.39+1.22*reach;
            j.armL.rotation.x=work?.9-.26*reach:.1;
            j.elbowL.rotation.x=.45+.21*cos(slow);
            j.torso.rotation.y=.18*cos(slow);
          }
        }
        // No physics bodies or pathfinding. Let someone crossing through
        // the group have the space in front of their eyes.
        const du=u-listener.u,dv=v-listener.v,d=Math.hypot(du,dv);
        if(d<.89 && (role==='dance'||role==='walk'||role==='talk')) {
          const k=(.89-d)/Math.max(.05,d);
          u+=du*k;v+=dv*k;
        }
        c.group.visible=d>.29;
        if(c.group.visible && role!=='sit' && role!=='dj') shadows.add(u,v,role==='dance');
        const {x,z}=p.at(u,v);
        c.group.position.set(x,root.position.y+a.y,z);
        c.group.rotation.y=p.angle+h;
        mat.map=a.source.map;
        const sweep=.5+.5*sin(t*.97+u*.88+v);
        const byCounter=plan.bars.some(b=>Math.abs(u-b.u)<1.55 && Math.abs(v-b.v)<b.d/2+.1);
        if(byCounter) mat.emissive.setRGB(1.02,.37,.11+.24*sweep);
        else if(v<p.gate) mat.emissive.setRGB(.98,.295,.081);
        else {
          const hot=clamp(.48+.28*u+.31*(sweep-.5)),k=role==='dj'?4.5:1.15+.36*pulse;
          mat.emissive.setRGB((.03+left[0]*(1-hot)+right[0]*hot)*k,
            .035+left[1]*(1-hot)+right[1]*hot,(.04+right[2]*hot+left[2]*(1-hot))*k);
        }
      }
    },
    dispose() {
      shadows.dispose();
      for(const {c,mat} of people) { mat.dispose(); c.dispose(); }
      people.length=0;
    },
  };
}
