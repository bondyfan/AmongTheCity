import { Skin, surfaceMap } from './skin.js';
import { jitter } from '../brook.js';

const cream=0xe0d99c, stripe=0xaac53b, olive=0x65772a, dark=0x31381c;

export function poolFrog() {
  const frog=new Skin();
  const speckle=(x,y,z)=>[x/57,(y-.7*Math.abs(z))/46];
  frog.map=speckle;
  // The head broadens into the shoulders. The pale vertebral line,
  // raised folds, eye mask and broken bars continue along the haunches.
  frog.hull([[-52,21,0,0],[-46,21,10,9],[-38,21,14,14],[-29,21,16,19],
    [-20,21,17,21],[-11,21,17,22],[-2,21,16,22],[6,22,16,21],[14,23,16,22],
    [20,24,16,23],[27,25,15,23],[33,26,14,22],[39,27,12,20],[45,28,10,17],
    [51,28,7,12],[56,28,4,7],[58,28,0,0]],(i,c,s,j)=>{
    if(c<-.35) return [cream,.8+.16*jitter(i,j)];
    if(c<-.22 && i>8) return dark;
    if(j===0) return stripe;
    if(i>7 && i<14 && c<.35 && c>-.12) return dark;
    const fleck=jitter(i,j,7);
    return [fleck<.24?dark:c>.48?0x57842c:olive,.81+.32*fleck];
  },26);
  const throat=frog.pivot([21,21,0]);
  frog.joint=throat;
  frog.oval(25,16,0,19,10,17,cream,12);
  const legs=[];
  for(const s of [-1,1]) {
    frog.joint=0;
    frog.map=()=>[0,0];
    frog.limb([-38,32,10*s],[1,35,13*s],1.9,stripe);
    frog.limb([1,35,13*s],[26,37,14*s],2,stripe);
    frog.oval(32,38,14*s,10,9,8,olive);
    frog.oval(35,39,s*19.5,6.6,6.7,4,0xb39337,14);
    frog.oval(36,39,s*21.3,5.6,2.4,3,0x151409,14);
    frog.oval(38,41,s*23.4,1.1,1.1,.7,0xfffce4,8);
    frog.oval(49,33,s*9,1.5,1.1,1,dark,8);
    frog.oval(17,29,21*s,5,5,1.6,0x83693d);
    frog.map=speckle;
    const hip=[-34,20,s*13],knee=[1,13,s*29],ankle=[-46,8,s*33];
    const bars=(i,c,u,j)=>i===2 && c>.1?dark:[olive,.82+.33*jitter(i,j,4)];
    const thigh=frog.pivot(hip);
    frog.joint=thigh;
    frog.limb(hip,knee,12,bars,12);
    const shin=frog.pivot(knee,thigh);
    frog.joint=shin;
    frog.limb(knee,ankle,7.8,bars,10);
    const foot=frog.pivot(ankle,shin);
    frog.joint=foot;
    const heel=[-23,3,s*40];
    frog.limb(ankle,heel,3.8,olive);
    for(let i=0;i<5;i++) frog.limb(heel,[-10+5*Math.sin(i*.8),1.6,s*(32+4*i)],1.35,0x819240,6);
    const shoulder=[14,23,s*16],elbow=[6,12,s*25],palm=[23,3.1,s*29];
    const arm=frog.pivot(shoulder);
    frog.joint=arm;
    frog.limb(shoulder,elbow,5.6,olive);
    const wrist=frog.pivot(elbow,arm);
    frog.joint=wrist;
    frog.limb(elbow,palm,4.1,olive);
    for(let i=0;i<4;i++) frog.limb(palm,[32+3*Math.sin(i),1.3,s*(24+3.6*i)],1.12,0x96a54b,6);
    legs.push({s,thigh,shin,foot,arm,wrist});
  }
  const mesh=frog.finish('Pool frog',.21,.35),bones=mesh.skeleton.bones;
  mesh.material.map=surfaceMap(64,(x,y)=>{
    const i=x>>3,j=y>>3;
    const u=x%8-2-4*jitter(i,j,7),v=y%8-2-4*jitter(i,j,9);
    const radius=1+2*jitter(i,j,4);
    return u*u+v*v<radius*radius?.27+.3*jitter(x,y,1):.78+.22*jitter(x,y,8);
  });
  function pose(t,kick,reach) {
    bones[throat].scale.y=1+.1*Math.sin(t*7)+.05*Math.sin(t*10);
    for(const leg of legs) {
      // The folded knees sweep laterally. The heel trails the hip
      // without swinging down through the soil during push-off.
      const sweep=leg.s*2.52*kick;
      bones[leg.thigh].rotation.set(0,-sweep,-.046*kick,'YZX');
      bones[leg.shin].rotation.set(0,sweep,-.26*kick,'YZX');
      bones[leg.foot].rotation.set(0,-sweep,.08*kick,'YZX');
      bones[leg.arm].rotation.z=1.05*reach;
      bones[leg.wrist].rotation.z=-.94*reach;
    }
  }
  return {mesh,pose};
}
