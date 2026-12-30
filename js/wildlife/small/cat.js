// One cycle is the ground distance between successive plants of the
// same paw. Coordinates below are in millimetres, relative to the spine.
export const walkStride=.408;
const tau=2*Math.PI;
const clamp=u=>Math.max(0,Math.min(1,u));
const ease=u=>u*u*(3-2*u);

export function catSpine(s) {
  const hips=s.pivot([0,0,0]),chest=s.pivot([0,0,0]);
  s.joint=x=>[hips,chest,ease(clamp((x+120)/220))];
  return {hips,chest};
}

// Place a tapered segment between two solved joint centres. The bind
// geometry runs down the local Y axis, with the pivot at the upper end.
function align(b,x,y,z,u,v,length) {
  b.position.set(x*.001,y*.001,z*.001);
  b.rotation.z=Math.atan2(u-x,y-v);
  b.scale.y=Math.hypot(u-x,v-y)/length;
}

function leg(s,front,side,main,light) {
  const segment=(length,r,end,color)=>{
    s.joint=s.pivot([0,0,0]);
    s.hull([[-r*.87,0,0,0],[-r*.55,0,r*.78,r*.62],[0,0,r,r*.79],
      [length*.25,0,r*1.03,r*.83],[length*.71,0,(r+end)*.49,(r+end)*.43],
      [length,0,end,end*.9],[length+end*.54,0,end*.74,end*.7],[length+end*.8,0,0,0]],
      color,10,p=>p.set(p.y,-p.x,p.z));
    return s.joint;
  };
  const a=82,b=front?91:86,c=front?29:61;
  const upper=segment(a,front?33:43,front?18:24,main);
  const lower=segment(b,front?18:22,front?13:14,main);
  const ankle=segment(c,14,13,front?light:main);
  const paw=s.joint=s.pivot([0,0,0]);
  s.oval(0,0,0,24,13,16,light,9);
  // Hind paw first, then the forepaw on that side. The opposite side
  // follows half a cycle later. Two or three paws support a walking cat.
  const offset=(side>0?.5:0)+(front?.23:0);
  return (bones,cycles,weight,fast,jump,turn,body,aState,ground)=>{
    const phase=cycles-(fast?(side>0?.08:0)+(front?.48:0):offset);
    const u=phase-Math.floor(phase),stance=fast?.27:.62;
    const k=clamp((u-stance)/(1-stance));
    const lift=Math.sin(Math.PI*k)**2;
    const reach=fast?138*Math.cos(Math.PI*u*2):walkStride*1000*(stance*.5-u+ease(k));
    const stride=weight*(1-jump),swing=lift*stride;
    const forward=(front?1:-1);
    const x=(front?125:-108)+reach*stride*(turn?.18:1)+forward*jump*109;
    const z=side*(front?36:40);
    let floor=0;
    if(aState && !jump && !turn && aState.at<=aState.path.approach) {
      const {path,at,dir,rig}=aState,scale=rig.mesh.scale.x;
      const q=Math.min(path.approach,Math.max(0,at+dir*x*.001*scale));
      floor=(ground(path,q)-aState.floor)*1000/scale;
    }
    const y=13+floor+swing*(fast?62:32)+jump*84;
    const toe=bones[paw];
    if(!toe.name) toe.name=(front?'fore':'hind')+(side>0?'Right':'Left');
    toe.position.set(x*.001,y*.001,z*.001);
    toe.rotation.z=-swing*(1-k)*1.12-.33*jump;

    // The wrist stays almost over the forepaw. The hind hock trails
    // the pad. Solve elbow and stifle on opposite sides of the limb.
    const bend=(front?.24:.58)+.002*reach*stride+forward*.42*swing-forward*.86*jump;
    const wx=x-c*Math.sin(bend),wy=y+c*Math.cos(bend);
    const sx=(front?116:-133)+reach*stride*(front?.32:.2)+body.position.x*1000;
    const sy=(front?201:190)+body.position.y*1000+5*swing;
    const dx=wx-sx,dy=wy-sy,d=Math.max(.01,Math.hypot(dx,dy));
    const along=(a*a-b*b+d*d)/(2*d),across=forward*Math.sqrt(Math.max(0,a*a-along*along));
    const jx=sx+(along*dx+across*dy)/d,jy=sy+(along*dy-across*dx)/d;
    align(bones[upper],sx,sy,z,jx,jy,a);
    align(bones[lower],jx,jy,z,wx,wy,b);
    align(bones[ankle],wx,wy,z,x,y,c);
  };
}

export function catPose(s,spine,head,[main,dark,light],cream) {
  const base=s.pivot([-171,190,0],spine.hips),mid=s.pivot([-302,178,0],base);
  const tip=s.pivot([-408,206,0],mid);
  s.joint=x=>x>-338?[base,mid,clamp((-x-238)/100)]:[mid,tip,clamp((-x-354)/85)];
  s.hull([[-485,286,0,0],[-478,277,16,17],[-465,248,20,20],
    [-449,227,22,22],[-427,210,22,22],[-396,198,23,23],[-360,185,23,23],
    [-322,172,23,23],[-286,170,24,24],[-244,179,25,25],[-182,198,20,20],[-153,187,0,0]],
    i=>i<2?cream:i%2?dark:main);
  const legs=[];
  for(const side of [-1,1]) for(const front of [false,true]) legs.push(leg(s,front,side,main,light));
  return (bones,t,phase,weight,alert,jump=0,state,ground)=>{
    const hips=bones[spine.hips],chest=bones[spine.chest];
    const fast=!!state?.gallop,turn=!!state?.turning;
    const sway=.005*weight*Math.sin(phase),bob=.005*weight*Math.sin(phase*2);
    const breath=.0018*Math.sin(3*t);
    hips.position.set(-.008*jump,bob-.012*jump,-sway);
    chest.position.set(.007*jump,breath-bob-.007*jump,sway);
    hips.rotation.x=.045*weight*Math.cos(phase);
    chest.rotation.x=-hips.rotation.x;
    bones[head].rotation.set(-chest.rotation.x,.25*Math.sin(1.7*t)*(1-weight),
      .08*alert-.09*(1-weight)*(1+Math.sin(2.4*t))+.025*Math.sin(phase*2)*weight);
    bones[base].rotation.set(0,.15*Math.sin(2.5*t)-.12*weight*Math.sin(phase),-.21+.19*alert);
    bones[mid].rotation.set(0,.18*Math.sin(2.5*t-.7),-.1+.09*Math.sin(2*t));
    bones[tip].rotation.set(0,.26*Math.sin(2.5*t-1.4),.15*Math.sin(3*t)-.13);
    for(let i=0;i<4;i++) legs[i](bones,phase/tau,weight,fast,jump,turn,i%2?chest:hips,state,ground);
  };
}
