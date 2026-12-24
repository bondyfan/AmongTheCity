import { desk as receptionDesk,counter,entry } from '../layout.js';
import { audience,dancers,face } from '../../../clubs/guests.js';
import { crowd } from '../../../clubs/crowd.js';
import { clamp } from '../../../clubs/plan.js';
import { pole } from './stage.js';

const {PI,sin,cos,atan2}=Math;
const room={at:(x,z)=>({x,z}),angle:0,palette:{left:[1.05,.55,.66],right:[1.76,.49,.35]}};
const smooth=x=>clamp(x)**2*(3-2*clamp(x));

export function floorPlan() {
  return audience(81,(list,add,random)=>{
    for(const [x,z,side] of [[26.44,-2.954,-1],[18.09,-8.715,1],[26.67,-8.715,1]]) {
      for(const s of [-1,1]) {
        const guest=add('sit',x+.36*s,z+.166*side,(side>0?PI:0)-side*.28*s,-.22);
        guest.chat=x;
        guest.turn=-side*s*PI/2;
      }
    }
    function friends(u,v,x,z) {
      const a=add('talk',u,v,0),b=add('talk',x,z,0);
      a.h=face(a,b)+.24;
      b.h=face(b,a)-.24;
      a.chat=b.chat=u+z;
      a.turn=PI;
      b.drink=true;
    }
    friends(16.99,-2.52,17.29,-3.39);
    friends(25.04,-4.57,25.39,-5.43);

    const {couple,dancer}=dancers(list,add,random);
    function pair(u,v,x,z) {
      const a={u,v},b={u:x,v:z};
      couple(a,b,face(a,b));
    }
    // Leave the central approach to the bar and the stairs clear.
    const first=list.length;
    pair(20.64,-2.99,21.72,-2.89);
    pair(23.24,-3.13,24.19,-3.62);
    pair(20.69,-5.41,21.56,-6.11);
    pair(23.43,-6.41,24.01,-5.49);
    dancer({u:21.37,v:-4.23},-2.24);
    dancer({u:22.46,v:-3.54},-1.42);
    dancer({u:23.38,v:-4.53},2.68);
    for(const [i,a] of list.slice(first).entries()) {
      a.y=.0086;
      a.style=[2,5,0,1,3,2,6,0,4,3,6][i];
      a.rate=[1,1,.5,.5,1,1,1,1,1,1.5,1][i];
    }
  });
}

// DupleX supplies planted steps, partner timing, speech, gaze and yielding.
// Let individual dancers relax for a few counts and look over at the act.
function respond(a,t,beats,show) {
  if(!a.c.group.visible || a.role==='staff')return;
  const {u,v,phase,c,mat}=a;
  const wash=.5+.5*sin(v*1.55+u*1.38+2*t);
  const spot=(u-22.32-1.54*cos(t*.62))**2+(v+4.67-.97*sin(t*.71))**2;
  mat.emissive.multiplyScalar(1.06+.72*Math.exp(-1.85*spot));
  mat.emissive.r+=.21+.44*wash;
  mat.emissive.b+=.18+.26*(1-wash);
  mat.emissive.g+=.28;
  // Only layer onto a newly evaluated pose, including at the reduced far rate.
  if(a.far && a.lastPose===a.tick)return;
  a.lastPose=a.tick;
  const j=c.parts;
  const rest=smooth((cos(beats*PI/16+phase)-.82)*8);
  const cue=show?smooth((sin(beats*PI/12+phase)-.09)*1.45):0;
  const target=atan2(u-pole.x,v-pole.z)-a.h;
  const turn=atan2(sin(target),cos(target));
  const look=cue*Math.max(-1,Math.min(1,turn))*(a.role==='dance'?.37+.34*rest:.69);
  j.head.rotation.y+=look;
  j.torso.rotation.y+=look*.36;
  if(!rest || a.role!=='dance')return;
  j.body.position.multiplyScalar(1-rest);
  j.body.position.y-=rest*.022;
  for(const s of [-1,1]) {
    const hand=s<0?'L':'R';
    const arm=j['arm'+hand].rotation,elbow=j['elbow'+hand].rotation;
    arm.x+=(.08-arm.x)*rest;
    arm.z+=(s*.16-arm.z)*rest;
    elbow.x+=(.39-elbow.x)*rest;
    const leg=j['leg'+hand].rotation,knee=j['knee'+hand].rotation,foot=j['foot'+hand].rotation;
    leg.x+=(.21-leg.x)*rest;
    leg.z+=(s*.14-leg.z)*rest;
    knee.x+=(-.42-knee.x)*rest;
    foot.x+=(.21-foot.x)*rest;
    foot.z+=(-s*.14-foot.z)*rest;
  }
}

export function makeGuests({T,root,solids}) {
  const anchors=new T.Group(),desk=new T.Group();
  desk.position.y=entry;
  root.add(anchors,desk);
  const staff=audience(82,(_,add)=>{
    add('staff',receptionDesk.x,receptionDesk.z-.776,PI).avatar='f04';
    add('staff',counter.x+.814,counter.z-.291,PI/2).avatar='f11';
  });
  const reception=crowd(desk,room,{guests:staff,blocks:[]});
  const blocks=solids.filter(b=>b.y0<1.8 && b.x1>16 && b.z0<0 && b.z1> -8).map(b=>({
    u:(b.x0+b.x1)/2,v:(b.z0+b.z1)/2,w:b.x1-b.x0,d:b.z1-b.z0,y:b.y0,h:b.y1-b.y0
  }));
  // Extra margins are for moving guests only, never for the player.
  blocks.push({u:22.48,v:-1.1,w:12.4,d:2.42,y:0,h:2},
    {u:22.45,v:-8.32,w:6.06,d:2.4,y:0,h:2});
  const floor=crowd(anchors,room,{guests:floorPlan(),blocks,visible:(a,p)=>p.u>4});
  return {
    step(t,{x,y=0,z},beats,show,near) {
      const listener={u:x,v:z},beat=beats*2*PI,pulse=.58+.36*cos(beat);
      const westSteps=x< -5.2 && Math.abs(z+7.3)<3.8;
      if((y>=2.42 || westSteps) && y<5.55 && x<18) {
        reception.step(t,beat,pulse,listener);
        for(const a of reception.people)a.mat.emissive.setRGB(1.75,1.31,1.04);
      } else reception.hide();
      if(!near)return floor.hide();
      // People on the balcony should not push apart the dancers below.
      if(y>1.8)listener.v=Math.max(2,z);
      floor.step(t,beat,pulse,listener);
      for(const a of floor.people)respond(a,t,beats,show);
    },
    dispose() {
      floor.dispose();
      reception.dispose();
      anchors.removeFromParent();
      desk.removeFromParent();
    }
  };
}
