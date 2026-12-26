import { Color, Float32BufferAttribute, MathUtils } from 'three';
import { SP, SPECIES, groundOf, rnd } from './treeshapes.js';
import { Soup, nearModel } from './treemodels.js';
import { climate } from './climate.js';

export function ultraTrees(s, regionId) {
  return regionId === 'cz' && s?.trees !== false &&
    (s?.preset === 'custom' ? s.customBase : s?.preset) === 'ultra';
}

// The same species, ground plane, tagged colour and surveyed radii as the
// chunk. Each habit controls the growth of a scaffold, including in winter.
// Fork count, lowest union, reach, foliage radius, vertical aspect, tip fall.
const habits = {
  [SP.OAK]:     [13, -.81, .78, .35, .76, .04],
  [SP.LINDEN]:  [12, -.77, .70, .38, 1.06, .12],
  [SP.MAPLE]:   [12, -.76, .72, .36, .94, .05],
  [SP.ASH]:     [11, -.67, .72, .32, .94, -.05],
  [SP.ROBINIA]: [10, -.69, .77, .32, .78, .03],
  [SP.BIRCH]:   [11, -.87, .65, .31, .94, .27],
  [SP.POPLAR]:  [14, -.95, .64, .36, .52, .03],
  [SP.PINE]:    [12, -1.43, .76, .36, .84, .01],
};
const {lerp, smoothstep} = MathUtils;
const tau = Math.PI * 2;
const colour = hex => new Color(hex).toArray();
const tint = (rgb, k) => rgb.map(c => c * k);
const point = (a, r, y) => [r * Math.cos(a), y, r * Math.sin(a)];
const between = (a,b,f) => a.map((v,i) => lerp(v,b[i],f));
const stream = seed => {
  let i = 0;
  return () => rnd(seed, ++i);
};

// Branch origins and trunk rings use the very same piecewise linear axis.
// A tall narrow spruce needs much less vertical movement in crown space.
function trunk(S, sp, variant, fork, bark) {
  const rand = stream(1103 + sp * 213 + variant * 151);
  const {tau:r, a} = SPECIES[sp], base = S.yg;
  const unit = r * (a[0] + a[1]) * .5;
  const spruce = sp === SP.SPRUCE, birch = sp === SP.BIRCH;
  const slim = spruce || sp === SP.POPLAR;
  const phase = rand() * tau, curve = slim ? .029 : sp === SP.OAK ? .143 : .106;
  const len = fork - base, twist = variant ? 1 : -1;
  const axis = [[0,base-1.6*unit,0,1.52], [0,base,0,1.42],
    [0,base+unit*1.1,0,1.15],
    [...point(phase-.61*twist,.31*curve,base+len*.34),1.01],
    [...point(phase+.69*twist,.78*curve,base+len*.71),.91],
    [...point(phase+.23*twist,curve,fork),.81],
    [...point(phase+2*twist,curve*.87,lerp(fork,.18,.52)),.61],
    [...point(phase+2.35*twist,curve*1.25,.18),.40]];
  if (!spruce) axis.push([...point(phase+3.1*twist,curve,.54),.22],
    [...point(phase+1.6*twist,curve*.85,.96),.025]);
  function at(y) {
    let i = 1;
    while (i < axis.length-1 && axis[i][1] < y) ++i;
    const a=axis[i-1], b=axis[i];
    return between(a,b,(y-a[1])/(b[1]-a[1])).slice(0,3);
  }

  const start = S.pos.length/3, sides = 16;
  const root = colour(birch ? 0x564f46 : sp === SP.PINE ? 0x695e55 : SPECIES[sp].bark);
  const flutes = variant ? 6 : 5;
  const uv = [];
  for (let j=0; j<axis.length; j++) {
    const [x,y,z,scale] = axis[j];
    const above = Math.max(0,y-base), flare = Math.exp(-above/(unit*2.7));
    const k = smoothstep(above,unit*1.3,sp===SP.PINE ? len : unit*8);
    const tone = between(root,bark,k);
    for (let i=0; i<=sides; ++i) {
      const u=i/sides, angle=tau*u, c=Math.cos(angle), s=Math.sin(angle);
      const rib=angle*flutes+phase+above*.91*twist;
      const swell=.035+.155*flare;
      const radius=r*scale*(1+swell*Math.cos(rib)+.072*Math.sin(angle*3+phase+y));
      const slope=flutes*swell*Math.sin(rib)+.09*Math.sin(angle*2+phase);
      const up=flare*.26+.045, norm=Math.hypot(1,slope,up);
      const n=[(c-s*slope)/norm,up/norm,(s+c*slope)/norm];
      const id=S.pos.length/3;
      S.pos.push(x+radius*c,y,z+radius*s);
      S.nor.push(...n); S.geo.push(...n);
      S.uv.push(S.sway(y),0);
      S.col.push(...tint(tone,.92-.26*flare+.085*Math.cos(rib)));
      // Reserve [2,3] for the continuous cylindrical bark unwrap. The
      // duplicate vertex at the seam keeps interpolation out of the trunk.
      uv.push(2+u,above);
      if (j && i) S.idx.push(id-sides-2,id-1,id-sides-1,id-sides-1,id-1,id);
    }
  }

  for (let i=0;i<flutes;i++) {
    const a=(tau*i-phase)/flutes, bend=(rand()-.5)*.49;
    const reach=2.1+rand()*1.14;
    const origin=at(base+unit*(1.9+rand()*1.4));
    const first=S.pos.length;
    // Hide the open end inside the bent trunk. Extend the trunk unwrap
    // across each buttress so a lighter, smooth band cannot cut the bark.
    S.tube([[...origin,.26*r],
      [...point(a,1.1*r,base+.72*unit),.49*r],
      [...point(a+bend*.45,1.62*r,base+.10*unit),.38*r],
      [...point(a+bend,reach*r,base-.68*unit),.08*r]],5,tint(root,.89),tint(root,.53));
    const heading=(a+tau)%tau;
    for (let j=first;j<S.pos.length;j+=3) {
      const y=S.pos[j+1], [x,,z]=at(y);
      const angle=Math.atan2(S.pos[j+2]-z,S.pos[j]-x);
      const u=j<first+15 ? heading/tau : angle/tau+Math.round((heading-angle)/tau);
      uv.push(2+u,y-base);
    }
  }
  // Some snapped branches still carry a dry fork below the live crown.
  // Vary their lengths independently of the roots and summer foliage.
  const stubs = sp===SP.PINE ? 6 : spruce ? 5 : 2;
  for (let i=0;i<stubs;i++) {
    const f=(i+rand())/stubs, y=base+len*(.28+.71*f), a=phase+i*2.4+rand()*.5;
    const origin=at(y), long=f>.39 && rand()<.71;
    const span=r*(long ? 3.8+rand()*4.6 : 1.37+rand()*1.7);
    const offset=(angle,lift)=>point(angle,span,lift).map((x,j)=>origin[j]+x);
    const end=offset(a,unit*(rand()*2.2-.61)), knee=between(origin,end,.61);
    knee[1]+=unit*(rand()-.44);
    const dark=tint(root,.58);
    S.tube([[...origin,.29*r],[...knee,.17*r],[...end,.04*r]],4,root,dark);
    if(long)S.tube([[...knee,.12*r],[...offset(a+.37,unit*1.8),.021*r]],3,dark,dark);
  }
  return {at, start, uv};
}

function finishStem(g,stem) {
  const coords=new Float32Array(g.attributes.position.count*2);
  coords.set(stem.uv,stem.start*2);
  g.setAttribute('uv1',new Float32BufferAttribute(coords,2));
  g.userData.ultraTree=true;
  return g;
}

// The atlas baker and the camera pools request exactly the same geometry.
// No model is grown per instance or per view.
export function ultraModel(sp, variant) {
  const bark=colour(SPECIES[sp].bark);
  if (sp===SP.SPRUCE) {
    let stem;
    const g=nearModel(sp,variant,S=>{stem=trunk(S,sp,variant,-.68,bark);});
    stem.start=g.userData.spruce.stem;
    // Closed stands lose their shaded lower whorls. Raise the skirt in
    // the atlas and shorten the corresponding WebGPU boughs equally.
    const lift=g.userData.spruce.lift=variant ? .17 : .035;
    const p=g.attributes.position;
    for (let i=0;i<stem.start;i++) {
      const y=lerp(p.getY(i),1.04,lift);
      // The upright, sunlit whorls retain more lateral growth. The
      // individual WebGPU boughs follow this profile in grownPoint.
      const width=1+.56*smoothstep(y,0,.79);
      p.setXYZ(i,p.getX(i)*width,y,p.getZ(i)*width);
    }
    return finishStem(g,stem);
  }
  if (!habits[sp]) return nearModel(sp,variant);
  const [count,union,reach,radius,aspect,fall]=habits[sp];
  const S=new Soup(-groundOf(sp)), r=SPECIES[sp].tau;
  const pine=sp===SP.PINE, birch=sp===SP.BIRCH, column=sp===SP.POPLAR;
  const fork=union-(pine ? (variant ? .49 : 0) : column ? 0 : variant ? .21 : .038);
  const leaves=pine || !climate.bare;
  const rand=stream(sp*157+variant*421+61), shape=stream(sp*311+variant*73+741);
  const wind=rand()*tau, phase=rand()*tau, arms=[];
  const twig=birch ? colour(0x554539) : tint(bark,.58);
  const mass=(c,w,h,depth,freq)=>{
    if (leaves) S.lobe(...c,w,h,depth,freq,shape,.29);
  };
  // Each whorl carries several staggered fans, including a smaller side
  // shoot in a different plane. A few exposed elbows interrupt the outline.
  for (let i=0;i<count;i++) {
    const f=(i+.3*rand())/count;
    const a=phase+i*2.4+.68*(rand()-.5);
    const side=rand()<.5 ? 1 : -1;
    const y=lerp(fork,pine ? .43 : .57,f);
    const lift=(pine ? .32 : column ? .21 : .24)+rand()*(pine ? .47 : .28);
    const h=Math.min(.83,y+lift);
    const breadth=column ? 1-.34*f*f : 1-.69*f*f;
    const spread=reach*breadth*(.78+.21*rand()+.085*Math.cos(wind-a));
    const w=radius*(.8+.32*rand())*(1-.18*f);
    const reachY=Math.min(aspect*w,1.025-h);
    const end=point(a,spread,h);
    const lateral=point(a+side*(.42+.41*rand()),spread*(.64+.41*rand()),h-.05-.12*rand());
    const drop=fall*(.58+.58*rand());
    const tip=point(a-side*.23,spread+.45*w,Math.max(pine ? -1.64 : -.97,h-drop-.085));
    // Break the outer fans into uneven layers on either side of the
    // branch. Reuse the triangles of the sheltered lobes at the fringe.
    const coarse=i%3!==0;
    mass(end,w,reachY,w*.93,coarse ? 1 : 2);
    mass(lateral,w*.84,w*aspect*.87,w*.76,1);
    mass(tip,w*.53,w*aspect*.78,w*.61,1);
    if (i%3!==1) {
      const bud=between(end,lateral,.47);
      bud[1]=Math.min(.86,h+.39*w);
      mass(bud,w*.68,Math.min(.23,w*aspect*.78),w*.62,1);
    }
    arms.push({a,y,end,lateral,tip,side,f});
  }
  if (leaves) {
    // Layering at the leader closes the cone without a solid core.
    mass([.02,.75,0],.28,.26,.29,2);
    mass([-.04,.36,.04],.41,pine ? .23 : .45,.4,1);
    if (!pine && !birch) mass([.07,-.19,-.04],.46,.39,.45,1);
  }
  const stem=trunk(S,sp,variant,fork,bark);
  const winter=stream(887 + variant*131 + sp*119);
  for (const {a,y,end,lateral,tip,side,f} of arms) {
    const start=stem.at(y), width=r*(.43-.23*f)*(column ? .63 : 1);
    const elbow=between(start,end,.5);
    elbow[0]-=side*Math.sin(a)*.09;
    elbow[2]+=side*Math.cos(a)*.09;
    elbow[1]=lerp(y,end[1],birch ? .74 : .19+.27*rand());
    const knuckle=between(elbow,end,.53);
    knuckle[1]+=(rand()-.44)*.12;
    // Continue the limb straight into its terminal shoot, sharing its
    // final ring instead of drawing two tubes from the knuckle to the end.
    S.tube([[...start,width],[...elbow,width*.69],[...knuckle,width*.45],
      [...end,width*.22],[...tip,.001]],4,bark,twig);
    const knee=between(elbow,lateral,.58);
    knee[1]+=birch ? .09 : -.057;
    S.tube([[...elbow,width*.52],[...knee,width*.31],[...lateral,.002]],3,twig,twig);
    if (!leaves) {
      for (const origin of [lateral,tip,end]) {
        const angle=a+winter()*2.6-1.3, span=.085+winter()*.15;
        const to=point(angle,span,(birch ? -.11 : .04)+winter()*.15).map((x,i)=>x+origin[i]);
        const fork=between(origin,to,.48);
        S.tube([[...origin,.0038],[...to,.0006]],3,twig,twig);
        S.tube([[...fork,.0025],[to[0]-.093*side,to[1]-.03,to[2]+.051,.0005]],3,twig,twig);
      }
    }
  }
  const g=finishStem(S.finish(.53),stem);
  if (!leaves) g.userData.fork={x:stem.at(fork)[0],y:fork};
  return g;
}
