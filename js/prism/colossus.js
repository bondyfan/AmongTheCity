import * as THREE from 'three';
import { carve } from './stone.js';

const rock=[.084,.092,.146], dark=[.022,.017,.041], peak=[.165,.135,.145];
const gold=[1.6,.33,.041], hot=[3.9,1.58,.42];
const smooth=THREE.MathUtils.smoothstep;
const vec=new THREE.Vector3();

// Search only at the start of an apparition. Query the same collision roof as
// the walker, including bespoke landmarks, courtyards and destroyed buildings.
export function findLedge(frame,world,side) {
  let best,score=Infinity;
  for(let dx=-32;dx<=32;dx+=5) for(let dz=-42;dz<=42;dz+=5) {
    const x=side*(68+dx),z=69+dz;
    vec.set(x,0,z).applyMatrix4(frame.matrixWorld);
    const top=world?.roofY?.(vec.x,vec.z,Infinity);
    if(!top) continue;
    const height=top-frame.position.y;
    if(height<1 || height>55) continue;
    const y=height/frame.scale.y;
    const cost=dx*dx+dz*dz-28*y;
    if(cost<score) { best={x,y,z,roof:true};score=cost; }
  }
  return best??{x:side*65,y:13,z:60,roof:false};
}

function mask(u) {
  const c=carve(u);
  c.oval([0,0,0],[17,22,14.4],rock,0,p=>{
    const {x,y,z}=p;
    const hill=(a,b,w,h)=>Math.exp(-((Math.abs(x)-a)**2/w+(y-b)**2/h));
    p.x*=1-.29*smooth(-y,.12,.97);
    if(z<0) return;
    p.z+=smooth(z,0,.4)*(
      .32*hill(0,-.08,.012,.12)-.23*hill(.36,.09,.056,.031)
      +.15*hill(.54,-.17,.063,.029)-.084*hill(0,-.52,.23,.012)
      +.1*hill(.37,.29,.12,.021)+.1*hill(0,-.76,.18,.042));
  });
  for(const s of [-1,1]) {
    c.oval([6.5*s,1.6,11.38],[5.6,3.8,2.4],dark,.26*s);
    c.branch([[1.1*s,4.1,14.7],[6*s,5.5,14.5],[13*s,9,10],[16*s,14,6]],[.44,2.25,1.6,.06],peak);
    c.branch([[3.5*s,-12,10.6],[10*s,-6,9.7],[14*s,-.6,8.4],[15*s,5,4]],[.3,1.7,1.96,.14],peak);
    c.branch([[12*s,7,0],[20*s,15,-3],[25*s,27,-4],[23*s,36,1]],[5.1,3.6,1.7,.01],dark);
    c.branch([[11*s,9,4],[19*s,17,1],[23*s,26,.1]],[.12,.52,.02],gold);
    for(let i=0;i<4;i++) {
      const x=(3+i*2.8)*s;
      c.branch([[x,10,9],[x*1.19,20-i*1.65,4],[x*1.48,28-i*2.4,-3]],[1.6,1.95,.01],rock);
      c.branch([[x,.1,13.2],[x*.86,-6-i*.6,13-i*.6],[x*.72,-16+i,8]],[.01,.22,.02],i===1?gold:dark);
    }
    c.oval([2*s,-5.7,14.7],[1.48,1.24,2.25],dark,-s*.2);
  }
  c.branch([[-7,-9.6,10.2],[-3,-10.6,12.25],[0,-10.1,12.6],[3,-10.6,12.25],[7,-9.6,10.2]],[.04,.59,.78,.59,.04],dark);
  c.oval([0,10.7,12.63],[1.6,4.4,.89],dark);
  c.oval([0,10.7,13.35],[.36,3.1,.35],gold);
  const head=c.mesh('Stone mask');
  const eyes=[];
  for(const side of [-1,1]){
    const e=carve(u);
    e.oval([0,0,0],[3.77,1.54,1.04],gold);
    e.oval([0,0,.49],[1.56,1.49,.89],hot);
    e.oval([0,0,1.31],[.37,1.12,.19],dark);
    const eye=e.mesh('Lid');
    eye.position.set(side*6.36,1.54,13.52);
    eye.rotation.z=.29*side;
    head.add(eye);
    eyes.push(eye);
  }
  return {head,eyes};
}

function trunk(u) {
  const c=carve(u);
  c.oval([0,-3,-5],[39,46,19],dark);
  c.oval([0,36,-4],[16,23,14],rock);
  for(const s of [-1,1]){
    c.oval([27*s,19,-6],[24,13,16],rock,-.26*s);
    for(let i=0;i<6;i++) {
      const y=23-i*5.6,w=39-1.6*i;
      c.branch([[1.9*s,y-9,15],[w*.54*s,y-2,14],[w*s,y,5]],[.2,3.6-i*.34,.25],i%2?rock:peak);
      c.branch([[1.9*s,y-11,14],[w*.54*s,y-6,13],[w*s,y-3,4]],[.04,.32,.01],gold);
    }
  }
  return c.mesh('Mantle');
}

function arm(u,side,target) {
  const s=side,{x,z}=target;
  const c=carve(u);
  // Shoulder in local space at (0,0,0), positive Z faces the street.
  c.branch([[0,0,0],[s*16,-9,4],[s*27,-28,18]],[13.2,11,8],rock);
  c.oval([0,-1,0],[13,13,14],rock);
  c.oval([s*27,-28,18],[8.6,9.3,9],rock);
  const upper=c.mesh('Upper arm');
  const fore=carve(u);
  fore.branch([[0,0,0],[s*1,-3,13],[0,0,43]],[8.6,9,5],rock);
  for(let i=-1;i<=1;i++) fore.branch([[s*5,1,1],[s*5,5,13],[s*i*3,3,41]],[.1,1.25,.25],peak);
  const lower=fore.mesh('Forearm');
  const h=carve(u);
  h.oval([0,4,-2],[8,4.25,10],rock);
  for(let i=0;i<4;i++) {
    const dx=(i-1.5)*3.45*s,dz=[14,17,16,12][i];
    h.branch([[dx*.62,5,1],[dx,4.5,6],[dx*1.22,2.6,dz-3],[dx*1.32,.19,dz]],[2.25,1.81,1.32,.11],rock);
    h.oval([dx,4.7,6],[1.87,1.94,1.96],peak);
  }
  h.branch([[-4*s,4,-3],[-9*s,3,1],[-13*s,.3,7]],[3.3,2.08,.06],rock);
  const palm=h.mesh(target.roof?'Roof hand':'Reaching hand');
  palm.position.set(x,target.y,z);
  const axis=new THREE.Vector3(0,0,1);
  function step(y,t,rise) {
    upper.position.set(39*s,y+19,-4);
    lower.position.set(66*s,y-9,14);
    palm.position.y=target.y+.07+11*(1-rise)+(target.roof?0:4*Math.sin(.63*t+s));
    palm.rotation.x=-.26*(1-rise);
    vec.set(x,palm.position.y+4,z-8).sub(lower.position);
    lower.scale.z=vec.length()/43;
    lower.quaternion.setFromUnitVectors(axis,vec.normalize());
  }
  return {upper,lower,palm,step};
}

export class Colossus {
  constructor(scene,world,player,pole,act) {
    this.act=act;
    const frame=this.frame=new THREE.Group();
    frame.name='Kolos';
    frame.position.set(player.pos.x,player.y,player.pos.z);
    const yaw=Math.atan2(-pole.x,-pole.z);
    frame.rotation.y=yaw;
    // Each return looms higher above the same neighbourhood. Transform both
    // the roof probes and their results so the palms still settle on buildings.
    const distance=202+act*21;
    frame.scale.setScalar(1.25+act*.58);
    frame.position.x-=Math.sin(yaw)*distance;
    frame.position.z-=Math.cos(yaw)*distance;
    frame.updateMatrixWorld(true);
    this.uniforms={age:{value:0},fade:{value:0}};
    const u=this.uniforms;
    this.body=trunk(u);
    Object.assign(this,mask(u));
    frame.add(this.body,this.head);
    this.hands=[-1,1].map(side=>{
      const a=arm(u,side,findLedge(frame,world,side));
      frame.add(a.upper,a.lower,a.palm);
      return a;
    });
    scene.add(frame);
  }
  step(t,opacity,soft,player) {
    const {head,eyes,frame}=this;
    const pulse=soft ? .16 : 1;
    const rise=smooth(t,0,7);
    this.uniforms.age.value=t;
    this.uniforms.fade.value=opacity;
    const breathe=Math.sin(t*.84)*pulse;
    const y=20+rise*4+1.3*breathe;
    this.body.position.y=y;
    const lean=(.5-.5*Math.cos(t*.46))*pulse;
    head.position.set(3.6*Math.sin(.39*t)*pulse, y+28+rise*17-11*lean,9+lean*23);
    frame.worldToLocal(vec.set(player.pos.x,player.y,player.pos.z));
    head.rotation.set(.32+this.act*.12+.23*lean,THREE.MathUtils.clamp(Math.atan2(vec.x,vec.z),-.62,.62),.1*Math.sin(t*.46+this.act)*pulse);
    const blink=Math.abs((t+1.1)%6-3);
    for(const eye of eyes) eye.scale.y=.035+.965*smooth(t,2,4)*(soft?1:smooth(blink,0,.23));
    for(let i=0;i<2;i++) this.hands[i].step(y,t,smooth(t,1+2*i,4+2*i));
  }
  dispose() {
    this.frame.removeFromParent();
    this.frame.traverse(m=>{ if(m.isMesh){m.geometry.dispose();m.material.dispose();} });
  }
}
