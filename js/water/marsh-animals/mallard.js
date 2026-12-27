import { Skin, surfaceMap } from './skin.js';
import { ease, jitter } from '../brook.js';

const black=0x201e1c,ivory=0xf2eed9,umber=0x50372a,straw=0xc19a67;

// Staggered rows of elliptical covert tips. The pale edges and centre
// shafts are pronounced in the hen, much finer on the grey flanks.
function plumage(drake) {
  return surfaceMap(128,(x,y)=>{
    const row=Math.floor(y/16),v=(y%16-8)/8;
    const u=((x+16*(row%2)+Math.round(7*v*v))%32)/32;
    const grain=jitter(x,y,105);
    const edge=ease((Math.abs(v)-.63)*4)+ease((.15-u)*8);
    return drake?.67+.13*edge+.08*Math.sin(1.7*y+u*5)+.19*grain:
      .27+.25*edge+.22*u+.31*grain+.14*(Math.abs(v)<.13);
  });
}

export function mallard(drake) {
  const bird=new Skin();
  const neck=bird.pivot([111,94,0]),head=bird.pivot([146,164,0],neck);
  const mottled=(i,j)=>[jitter(i,j,67)<.37?0xa47648:0xe6be83,.86+.22*jitter(i,j,1)];
  // One continuous breast, nape and crown. Blend the two pivots at
  // the collar and cheeks, keeping the rear and folded wings rigid.
  const profile=[
    [-55,9,0,0],[-46,12,95,53],[-31,12,144,76],[-14,15,172,90],[4,17,187,97],
    [23,21,199,101],[42,24,206,102],[58,26,209,100],[70,23,204,96],[81,8,183,91],
    [92,-15,153,83],[99,-45,119,72],[105,-76,84,59],[111,-100,59,48],
    [118,-111,48,42],[120,-112,47,41],[127,-117,44,40],[129,-118,44,40],
    [142,-127,42,40],[151,-136,43,41],[158,-148,48,44],[166,-155,55,47],
    [177,-159,59,49],[188,-161,60,49],[197,-161,58,47],[201,-160,56,46],
    [210,-158,51,43],[215,-156,48,40],[224,-153,41,34],[231,-152,31,26],
    [236,-151,20,17],[239,-150,0,0]];
  bird.joint=(x,y)=>y<140?[0,neck,ease((y-81)/48)*ease((x-30)/55)]:
    [neck,head,ease((y-142)/32)];
  bird.map=(x,y,z)=>[(x+.23*Math.abs(z))/128,(y-.18*x-.36*Math.abs(z))/114];
  bird.hull(profile,(i,c,s,j)=>{
    const [y,offset,r]=profile[i],x=-offset-r*c;
    if(!drake) {
      if(y<158) return mottled(i,j);
      if(y>=215) return umber;
      if(y>=201) return 0xf3cb90;
      if(y>=188) return 0x4c3021;
      return y>=177?straw:0xe2c188;
    }
    if(y>=129) return [y>=215?0x153e35:y<151?0x0e3834:0x147058,.84+.28*jitter(i,j)];
    if(y>=120) return c>.68?0x154738:ivory;
    if(y>=111 || x>86-.23*y) return [0x9b472e,.85+.3*jitter(i,j)];
    if(x< -168) return y>52?black:ivory;
    return [y>78?0x726251:0xd9d7cf,.81+.2*jitter(i,j)];
  },36,p=>p.set(-p.y,p.x,p.z));
  bird.joint=0;
  for(const s of [-1,1]) {
    // Pointed primaries and the blue speculum edged in two light bars.
    bird.hull([[-238,79,0,0,30*s],[-197,78,11,18,42*s],[-163,77,20,26,53*s],
      [-143,75,22,28,58*s],[-137,75,23,29,59*s],[-132,76,24,30,60*s],
      [-124,76,25,32,61*s],[-82,75,31,36,64*s],[-78,75,32,36,65*s],
      [-71,75,33,36,66*s],[-64,75,34,36,66*s],[-48,75,35,36,67*s],
      [-26,75,35,36,67*s],[0,76,32,36,65*s],[23,76,29,33,62*s],[48,77,21,26,58*s],
      [69,77,0,0,52*s]],(i,c,d,j)=>{
      if(i<3) return [0x433d37,.7+.32*(j%2)];
      if(d*s>.48 && c<.35 && i<11) {
        if(i===3 || i===10) return ivory;
        if(i===4 || i===9) return black;
        return [0x39499b,.63+.49*(j%2)];
      }
      if(!drake) return mottled(i,j);
      return [c<-.68?0xb5aba0:0x847969,.76+.34*jitter(i,j,5)];
    },22);
    for(let i=0;i<5;i++) {
      const z=s*(i*11+4),x=-274+7*i;
      bird.limb([x,84-4*i,z],[-181,65,z],8,i>2?ivory:drake?black:umber);
    }
    if(drake) {
      bird.limb([-190,75,s*13],[-235,100,s*13],6,black);
      bird.limb([-235,100,s*13],[-227,110,s*13],5,black);
      bird.limb([-227,110,s*13],[-213,108,s*13],4,black);
    }
  }
  bird.joint=head;
  bird.map=()=>[.01,.01];
  bird.hull([[190,184,0,0],[208,186,19,21],[220,182,12,19],[235,178,8,18],
    [253,176,6,20],[271,175,6,22],[281,175,5,18],[287,175,4,10],[289,175,0,0]],
  (i,c)=>i>=7?black:c<-.45?0xbe7725:drake?0xffc33c:c>.54?umber:0xd98640,18);
  for(const s of [-1,1]) {
    bird.oval(234,185,s*10,5,2,2,umber,8);
    bird.oval(181,195,s*43,7,7,3,0x714926,14);
    bird.oval(182,195,s*44,5.7,5.7,3,0x0d0b09,14);
    bird.oval(184,197,s*46.7,1.3,1.3,.7,ivory,8);
  }
  const mesh=bird.finish(drake?'Mallard drake':'Mallard hen',.42,.82);
  mesh.material.map=plumage(drake);
  const bones=mesh.skeleton.bones;
  function pose(t,turn) {
    const dip=Math.pow(Math.max(0,Math.sin(.61*t)),14);
    bones[neck].rotation.set(0,.15*Math.sin(1.7*t),-.38*dip+.03*Math.sin(4*t),'YZX');
    bones[head].rotation.set(.045*Math.sin(t),turn+.37*Math.sin(1.11*t)+.1*Math.sin(t*3),
      -.48*dip+.04*Math.cos(3.2*t),'YZX');
  }
  return {mesh,pose};
}
