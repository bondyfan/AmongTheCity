import { MathUtils } from 'three';
import { ease } from '../cut.js';
import { stamp, thickness } from './fall.js';
import { joint } from './model.js';

// Toe pointing across the frame. The ball of the foot bears the weight,
// directly over the settled paper, with the ankle 15 cm behind it.
export function boot(parent,art,shadow) {
  const shoe=joint(parent,'Crossing boot');
  const shin=joint(shoe,'Ankle',0,107,-152);
  const sole=art.finish(.86);
  const leather=art.finish(.59);
  const n=art.mobile ? 16 : 32;
  function flat(a,b,h,k,t) {
    const square=c=>Math.abs(c)<1e-6 ? 0 : Math.abs(c)**(-.56);
    return [a*square(Math.cos(t)),b*square(Math.sin(t)),h,k];
  }
  art.part(shoe,'Rubber sole and tread',sole,(loft,thread)=>{
    const contours=[
      [-217,0,20],[-214,24,17],[-201,40,16],[-168,45,16],[-114,42,18],
      [-95,43,17],[-65,49,16],[-23,55,16],[8,54,16],[31,48,17],
      [49,38,19],[60,23,22],[64,0,24],
    ];
    loft('z',0x2a2827,contours.map(([z,w,y])=>[z,w,w ? 11 : 0,0,y]),n,flat);
    loft('z',0x674331,contours.map(([z,w,y])=>[z,w*1.012,w ? 3.8 : 0,0,y+11]),n,flat);
    // Blocks stand proud of the sole. The centre lug is over the paper.
    for (const [z,w,lift] of [[-192,39,0],[-174,43,0],[-156,43,0],[-138,41,0],
      [-72,45,0],[-54,49,0],[-36,52,0],[-18,53,0],[0,52,0],[18,50,.6],[36,43,2],[50,32,5]]) {
      loft('z',0x242121,[
        [z-8,0,0,0,7+lift],[z-7,w-1,4,0,6+lift],[z-5,w,5,0,5+lift],
        [z+5,w,5,0,5+lift],[z+7,w-1,4,0,6+lift],[z+8,0,0,0,7+lift],
      ],12,flat);
    }
    for (const side of [-1,1]) {
      thread(0x996c49,contours.map(([z,w,y])=>[side*w*1.01,y+11,z]),1.2);
      if (!art.mobile) for (let i=1;i<contours.length;i++) {
        const [z,w,y]=contours[i], [prev,a,b]=contours[i-1];
        const count=Math.max(1,Math.round((z-prev)/9));
        const p=t=>[side*(MathUtils.lerp(a,w,t)*1.01+.7),MathUtils.lerp(b,y,t)+12.2,MathUtils.lerp(prev,z,t)];
        for (let j=0;j<count;j++) thread(0xd0a276,[p(j/count),p((j+.57)/count)],.48,4);
      }
    }
  });
  art.part(shoe,'Creased leather and laces',leather,(loft,thread)=>{
    loft('z',0x50342b,[
      [-213,0,0,0,47],[-205,32,44,0,68],[-189,40,56,0,78],
      [-153,43,66,0,83],[-124,43,62,0,80],[-96,41,47,0,66],
      [-71,46,36,0,56],[-48,50,31,0,50],[-38,51,29,0,48,.84],
      [-33,52,31,0,50],[-26,52,28,0,48,.9],[-14,52,29,0,48],
      [11,50,29,0,47],[35,43,25,0,45],[52,30,18,0,43],[60,0,0,0,38],
    ],n,(a,b,h,k,t)=>[a,b,h,k*(.88+.12*Math.sin(t)+.05*Math.cos(t*9+h))]);
    loft('y',0x432d26,[
      [72,42,55,0,-153],[116,45,54,0,-152],[139,47,55,0,-152],
      [147,46,55,0,-152,.8],[148,37,48,0,-152,.38],
    ],n);
    for (const s of [-1,1]) {
      thread(0x89604a,[[s*46,41,32],[s*51,47,8],[s*50,55,-39],
        [s*43,71,-77],[s*38,93,-106],[s*41,123,-127]],1);
      for (let i=0;i<4;i++) {
        const y=85+9*i, z=-61-12*i;
        thread(0x2c211e,[[s*27,y-5,z],[0,y+6,z-6],[-s*27,y+4,z-12]],2.3);
        thread(0x94735a,[[s*27,y-6,z],[s*27,y-3,z+1]],3.8,8);
      }
    }
  });
  art.part(shin,'Trouser hem',art.finish(.94),loft=>{
    loft('y',0x333e49,[
      [12,35,43],[20,55,62,0,-3,.72],[25,57,65],[32,57,65,0,0,.92],
      [43,52,59],[66,62,67,-4,-4],[81,58,60,-4,4,.72],[103,64,69,2,1],
      [167,59,65,2,5],[340,66,77,5,22],[750,81,92,15,30],
    ],n,(a,b,h,k,t)=>{
      const crease=Math.sin(6*t+h*.009)+.4*Math.cos(9*t);
      return [a+3*crease,b-3*crease,h+5*Math.sin(2*t+h*.02),k*(1+.14*crease)];
    });
  });
  const floor=shadow('Boot contact'), toe=shadow('Toe contact');
  return t=>{
    shoe.visible=t>2.91;
    const stride=ease(t,2.91,stamp), grind=ease(t,stamp+.03,stamp+.2);
    const heel=ease(t,3.04,stamp-.02);
    const x=-35*(1-stride), z=-410*(1-stride);
    const yaw=.18-.21*grind+.055*ease(t,3.55,3.7);
    const y=thickness(t)+134*(1-heel);
    shoe.position.set(x,y,z);
    shoe.rotation.set(-.14*(1-heel)+.029*grind,yaw,0,'YXZ');
    shin.rotation.x=.25*(1-stride)-.19*ease(t,3.3,3.64);
    shin.rotation.z=-.12*grind;
    floor(x-71*Math.sin(yaw),z-71*Math.cos(yaw),yaw,199+y,429+y,.73*stride);
    toe(x,z,yaw,143+y,175+y,.7*heel);
  };
}
