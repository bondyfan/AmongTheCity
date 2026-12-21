import {studio,black,nickel,steel,tiles,stone,led,wall,pane} from './geometry.js';
import {materials} from './materials.js';
import {lightbox} from './sign.js';
import {station,wash,reception} from './furniture.js';

// Unit 181. The public floor plan polygon is about 7.94 by 9.77 m at its
// longest axes, with a shallower left pane and a clipped Bushman corner.
// Sources checked 2026-12-21, https://www.palacpardubice.cz/map-data.php?tenant=palacpardubice
// https://www.palacpardubice.cz/sluzby-zabava/coco-barbershop/
// https://noona.app/cs/cocobarbershopco/ and https://www.firmy.cz/detail/13813583-coco-barbershop-pardubice-zelene-predmesti.html
// Mullions, heights, rear fittings and spacing are inferred from the photos.
const outline=[[-3.924,2.658],[-2.014,2.13],[.61,.952],[2.012,.11],[3.913,2.235]];
const charcoal=0x23252b,white=0xe7f4ff;

function storefront(k,g){
  const {box,bar,face,partition}=g;
  const [left,jamb,post,,end]=outline;
  for(let i=0;i<4;i++){
    const p=outline[i],q=outline[i+1];
    const at=(t,h)=>[p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t,h];
    // Clip the marble and dark ceiling to the same facets as the glazing.
    for(const [h,c,m] of [[.026,0x181a20,stone],[4.14,0x111217,0]]){
      face(at(0,h),at(1,h),[q[0],9.93,h],[p[0],9.93,h],c,m);
    }
    face(at(0,3.916),at(1,3.916),[q[0],.014,3.916],[p[0],.014,3.916],0xe8dfce,led);
    bar(p,q,3.876,.18,.84,0xf5ebd7,led);
    bar(p,q,3.835,.15,.057,black);
    bar(p,q,3.904,.216,.019,0xffefcd,led);
    if(i===1){
      bar(p,q,.017,.089,.015,nickel,steel);
      lightbox(k,g,jamb,post);
      continue;
    }
    if(i===3){
      partition(p,q,.137,3.87);
      bar(p,q,0,.137,3.85,charcoal);
      for(let j=0;j<24;j++){
        const [x,z]=at((j+.5)/24,0);
        box(x,z,.1,.132,.132,3.68,black,steel);
      }
    }else{
      partition(p,q,.107,.116);
      g.part('front'+i,()=>{
        partition(p,q,.055,3.735,.115);
        face(at(0,.115),at(1,.115),at(1,3.85),at(0,3.85),0xffffff,pane);
        const [x,z]=at(.5,0);
        box(x,z,.085,.014,.014,3.759,0x949ca2,steel);
      },'glass');
    }
    bar(p,q,0,.107,.116,0x101116);
  }
  for(const [x,z] of outline){
    box(x,z,0,.132,.143,3.87,0x101114,0,true);
    box(x-.034,z-.074,.1,.014,.011,3.68,0x68676a,steel);
  }
  // Only the soffit bridges the recess. The gallery floor remains open
  // right up to each pane, including the approach from Costa Coffee.
  for(const [x,z] of [left,end]){
    box(x,z/2,3.915,.139,z,.803,0xe5dfd9);
  }
  box(left[0],left[1]-.119,0,.139,.11,3.892,0x9a1d21,0,true);
  box(0,.046,3.915,7.88,.085,.81,0xf5ebd7,led);
  box(0,.071,4.27,7.9,.129,.072,0xfff6dd,led);
  box(-.67,1.936,2.753,.326,.047,.145,0x29aa67,led);
  box(-.67,1.907,2.786,.159,.014,.043,white,led);
}

function ceiling(g,k){
  const {box,bar,cylinder,detail,point}=g,lights=k.lighting?.fixtures;
  for(let i=0;i<11;i++)box(0,2.77+i*.652,4.024,7.74,.07,.121,charcoal);
  box(.1,6.239,3.712,.671,6.88,.313,0x24252a);
  box(1.238,2.972,3.712,2.92,.351,.313,charcoal);
  for(let i=0;i<5;i++)box(.1,3.75+i*1.35,3.701,.695,.031,.331,0x424047);
  for(const s of [-1,1]){
    box(2.42*s,5.98,3.769,.062,6.96,.071,black);
    for(let j=0;j<5;j++){
      cylinder(3.43*s,3.1+j*1.45,3.502,.078,.256,black);
      const start=k.data?.coco.c.length;
      cylinder(3.43*s,3.1+j*1.45,3.489,.065,.016,0xfff0dc,led);
      if(lights){
        const [u,v,y]=point([3.43*s,3.1+j*1.45,3.489]);
        const spot=lights.salonSpot(s,j,u,v,y);
        lights.box(spot,u,v,y,.14,.14,.017);
        lights.bind(spot,start,'coco');
      }
    }
    // Shared edges are emitted once, even where three cells meet.
    const seen=new Set(),panel=lights?.salon(s,...point([2.55*s,5.56,2.901]));
    for(let i=-1;i<=1;i++)for(let j=-3;j<=3;j++){
      const x=2.55*s+i*.735,z=5.56+(j+Math.abs(i)*.5)*.49*Math.sqrt(3);
      if(Math.abs(z-5.56)>2.34)continue;
      const around=n=>[x+Math.cos(n*Math.PI/3)*.49,z+Math.sin(n*Math.PI/3)*.49];
      for(let n=0;n<6;n++){
        const p=around(n),q=around(n+1);
        const key=Math.round((p[0]+q[0])*100)*10000+Math.round((p[1]+q[1])*100);
        if(seen.has(key))continue;
        seen.add(key);
        if(detail)bar(p,q,2.944,.056,.031,0x747881,steel);
        const start=k.data?.coco.c.length;
        bar(p,q,2.901,.049,.045,white,led);
        if(panel){
          lights.segment(panel,point([...p,2.901]),point([...q,2.901]),.056,.045);
          lights.bind(panel,start,'coco');
        }
      }
      if(i===0)box(x+.49,z,2.945,.013,.013,1.15,nickel,steel);
    }
  }
}

function rear(g){
  const {box,face}=g;
  box(0,9.923,0,7.97,.145,4.726,0x0f1015,0,true);
  const p=(x,h)=>[x,9.845,h];
  face(p(-3.9,.021),p(3.9,.021),p(3.9,4.14),p(-3.9,4.14),0x111116,tiles);
  box(-2.828,9.805,.03,1.015,.103,2.243,black);
  box(-2.828,9.739,.03,.924,.034,2.161,0x333843);
  box(-2.5,9.702,.994,.145,.05,.024,nickel,steel);
  for(const x of [-.84,.84])g.part('wash'+x,()=>wash(g,x));
  g.part('cabinet',()=>{
    box(2.745,9.566,.03,1.313,.481,1.032,black,0,true);
    box(2.745,9.566,1.059,1.371,.488,.052,0x535152);
    for(let i=0;i<5;i++)box(2.447,9.54,1.117+.066*i,.49,.332,.063,i%2?0x56545a:0x35343a);
  },'shelf');
  g.part('screen',()=>{
    box(2.73,9.741,1.855,1.467,.074,.84,black);
    box(2.73,9.699,1.893,1.397,.017,.767,0x202534,steel);
  });
}

export function coco(k,front,y,detail){
  materials(k,front,y);
  const g=studio(k,front,y,detail);
  storefront(k,g);
  ceiling(g,k);
  rear(g);
  reception(g);
  for(const s of [-1,1]){
    const z=s<0?outline[0][1]:outline[4][1];
    g.box(s*3.921,(10+z)/2,0,.149,10-z,4.727,s<0?0xb5b3ac:0x303036,wall,true);
    g.box(s*3.832,(10+z)/2,.035,.041,10-z,.116,black);
    for(let i=0;i<3;i++)station(g,s,3.95+2*i,i+(s<0?0:4));
  }
}
