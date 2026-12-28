import { ease } from '../cut.js';
import { joint } from './model.js';

// The origin is the pinch between the two distal pads. +Z points out
// along the fingers, -X towards the nails, +Y towards the thumb.
export function hand(parent,art) {
  const palm=joint(parent,'Releasing hand');
  const skin=art.finish(.68);
  const flesh=0xc98969, pad=0xd99679;
  function skinTone(a,b,h,k,angle) {
    const grain=.026*Math.sin(h*3.1+angle*7)+.017*Math.cos(angle*11-h);
    return [a,b,h,k*(.94+.07*Math.max(0,-Math.cos(angle))+grain)];
  }
  art.part(palm,'Wrist and metacarpals',skin,(loft,thread)=>{
    loft('z',flesh,[
      [-235,28,34,11,-14],[-172,22,32,8,-14],[-154,19,32,7,-14],
      [-137,21,35,7,-14],[-110,22,43,6,-15],[-89,19,45,5,-17],
      [-76,16,43,4,-18],[-68,13,39,4,-17],[-60,6,26,4,-15],[-59,0,0,4,-16],
    ],24,skinTone);
    // The thumb folds behind the index finger, the other fingers curl
    // successively farther into the palm.
    loft('z',flesh,[
      [-143,0,0,11,5],[-118,17,17,17,17],[-92,14,14,26,23,.94],
      [-83,13,13,30,22],[-71,12,12,36,17],[-57,11,11,41,9],
      [-48,9,10,43,5],[-43,0,0,43,4],
    ]);
    for (let i=0;i<2;i++) {
      const y=-32-i*18, h=-74-i*6;
      loft('z',flesh,[
        [h-16,0,0,1,y],[h,12,10,0,y],[h+20,10,9,3,y-1],
        [h+31,10,9,8,y-2],[h+36,8,8,14,y-2],[h+41,0,0,19,y-2],
      ]);
      loft('x',pad,[
        [4,0,0,y-1,h+25],[10,9,10,y-2,h+30],[20,9,9,y-2,h+31],
        [29,8,9,y,h+27],[38,8,8,y+1,h+19],[43,6,7,y+1,h+13],[45,0,0,y+1,h+11],
      ]);
    }
    for (const y of [-32,-12,9]) {
      thread(0xba7c60,[[-12,-11+y*.4,-153],[-14,y*.75,-108],[-11,y,-78]],1.15);
    }
  });
  art.part(palm,'Worn knit cuff',art.finish(.96),loft=>{
    loft('z',0x2d3946,[
      [-450,55,64,32,-4],[-281,44,55,20,-11],[-256,48,53,13,-13],
      [-226,41,47,10,-16],[-219,43,48,9,-14,.8],[-214,34,39,8,-14,.63],
      [-184,32,40,7,-14],[-180,30,37,7,-14],[-182,18,24,7,-14,.3],
    ],art.mobile ? 32 : 64,(a,b,h,k,angle)=>{
      const rib=Math.cos(angle*(art.mobile ? 16 : 32));
      return [a,b,h,k*(1+rib*.17)];
    });
  });

  function finger(side,base) {
    const name=side>0 ? 'Index' : 'Middle';
    const knuckle=joint(palm,name,0,side*12.1,-base);
    const tip=joint(knuckle,name+' flexion',0,0,base-17);
    const n=art.mobile ? 16 : 28;
    art.part(knuckle,name+' knuckles',skin,loft=>{
      const pip=base-39;
      loft('z',flesh,[
        [-14,0,0],[-7,12,11,0,-side*1.6],[1,13,11.3,-1,-side*1.5,.9],
        [9,11.6,10.6,-2,-side],[pip-6,10.4,9.9,-4],
        [pip-2,10.9,10.2,-4,0,.92],[pip-.7,10.6,10.2,-4,0,.75],
        [pip,11.2,10.3,-4,0,.98],[pip+1.6,10.9,10,-4,0,.89],
        [pip+7,9.7,9.4,-3],[base-20,8.9,9,-1],[base-16,8.4,8.3,0,0,.84],
        [base-12,0,0],
      ],n,skinTone);
    });
    art.part(tip,name+' pad and nail',skin,loft=>{
      loft('z',pad,[
        [-5,0,0],[-2,8.7,8.8,-1,0,.95],[0,9,8.9,-.6,0,.78],
        [.7,9.1,9,-.5,0,.9],[1.6,8.9,8.9,-.3,0,.84],[4,8.5,8.5],
        [7,8.2,8.25],[11,8.3,8.2,.25],[16,8.2,8.25,.45],
        [20,7.8,8,.75],[23,6.6,6.7,1],[25,4.7,5.1,1.2],[26.5,0,0,2],
      ],n,skinTone);
      loft('z',0xe8a990,[
        [6,0,0,-8],[7,.82,4.2,-7.7,0,.79],[8,1.3,5.1,-7.4],
        [11,1.35,5.7,-7.15],[17,1.28,5.65,-6.76],[20,1.12,5.3,-6.45],
        [21,1,4.8,-6.25,0,1.2],[22,.8,4,-6,0,1.33],[22.6,0,0,-5.7],
      ],n);
    });
    return (t,open)=>{
      const curl=ease(t,.75,1.12);
      knuckle.rotation.x=-side*(side>0 ? .19 : .25)*open;
      knuckle.rotation.y=(side>0 ? -.08 : .35)*curl;
      tip.rotation.y=.43*curl-.1*open;
      tip.rotation.x=-side*.11*open;
    };
  }
  const index=finger(1,69), middle=finger(-1,76);
  return (t,grip,turn)=>{
    palm.visible=t<1.6;
    if (!palm.visible) return;
    const release=ease(t,.68,.86);
    const pull=ease(t,.77,1.59);
    palm.position.copy(grip);
    palm.position.x+=16*release+38*pull;
    palm.position.z+=11*release-400*pull;
    palm.position.y+=19*release+80*pull;
    palm.rotation.set(turn-.37*pull,.38*pull,.23*pull);
    index(t,release);
    middle(t,release);
  };
}
