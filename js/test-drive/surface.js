import { Batch, WHITE, BLUE, RED } from './mesh.js';
import { SURF } from '../surfaces.js';
import { GATE, WIDTH, junction } from './course.js';

export function surface(group,{height:y,course},material) {
  const ground=layer=>new Batch(null,true,layer);
  const gravel=ground(SURF.gravel), asphalt=ground(SURF.asphalt), paint=ground(SURF.paint);
  const corner=(x,z,h)=>[x,y(x,z)+h,z];
  // Match the city's asphalt attributes. U runs across the road in 1/16
  // increments per lane. V is wear, zero on the apron between pit boxes.
  const drive=(batch,a,b,c,d,col,lanes,wear)=>{
    batch.quad(a,b,c,d,col,.25,wear,.25+lanes/16,wear);
  };
  const patch=(batch,x,z,w,d,h,col,wear=0)=>{
    drive(batch,corner(x,z,h),corner(x+w,z,h),corner(x+w,z+d,h),corner(x,z+d,h),
      col,2,wear);
  };
  function strip(batch,a,b,lo,hi,h,col) {
    const at=(p,n)=>corner(p.x+p.nx*n,p.z+p.nz*n,h);
    drive(batch,at(a,lo),at(a,hi),at(b,hi),at(b,lo),col,4,batch===asphalt ? .22 : 0);
  }
  for(let i=1;i<course.nodes.length;i++) {
    const a=course.nodes[i-1],b=course.nodes[i];
    strip(asphalt,a,b,-WIDTH,WIDTH,0,0x5c6166);
    const turn=a.turn;
    for(const sign of [-1,1]) {
      strip(paint,a,b,sign*(WIDTH-.28),sign*(WIDTH-.08),.018,WHITE);
      const curb=Math.abs(turn)>.003;
      strip(paint,a,b,sign*WIDTH,sign*(WIDTH+1),.012,curb?(i%2?WHITE:RED):0x83827c);
      const edge=p=>corner(p.x+p.nx*sign*(WIDTH+1),p.z+p.nz*sign*(WIDTH+1),.012);
      const skirt=p=>corner(p.x+p.nx*sign*(WIDTH+1.15),p.z+p.nz*sign*(WIDTH+1.15),-.28);
      paint.quad(edge(a),skirt(a),skirt(b),edge(b),0x6a6b63);
      const outer=turn*sign<-.003;
      if(curb) {
        strip(paint,a,b,sign*(WIDTH+1),sign*(WIDTH+2.6),-.018,0x15877d);
        strip(paint,a,b,sign*(WIDTH+2.6),sign*(WIDTH+3),-.016,WHITE);
        if(outer) {
          strip(paint,a,b,sign*(WIDTH+3),sign*(WIDTH+5),-.025,BLUE);
          strip(gravel,a,b,sign*(WIDTH+5),sign*(WIDTH+12),-.065,0xc0ad8e);
        }
      }
    }
  }
  // Start grid, sensor loops at each split, bright lead-in to the pit road.
  const mark=(s,l,lo,hi,col,h=.034)=>strip(paint,course.point(s),course.point(s+l),lo,hi,h,col);
  for(let i=0;i<14;i++) {
    const s=-9-i*8,n=i%2?-3.2:3.2;
    mark(s,.14,n-1.6,n+1.6,WHITE);
    for(const k of [-1,1])mark(s-2.8,2.9,n+1.46*k,n+1.6*k,WHITE);
    mark(s+.38,.18,n-.55,n+.55,0xf5c345);
  }
  for(let i=0;i<32;i++) for(let j=0;j<3;j++)
    mark(j*.47,.47,(i-16)*.47,(i-15)*.47,(i+j)%2?WHITE:0x161b23);
  for(const s of [course.length/3,course.length*2/3]) mark(s,.35,-7.7,7.7,WHITE);
  for(let x=-292;x<126;x+=5)for(let z=-235;z< -194;z+=5)patch(asphalt,x,z,5,5,-.03,0x666d72);
  for(let x=-215;x<21;x+=4)patch(paint,x,-224,.19,7,-.015,WHITE);
  patch(paint,-216,-227,245,.25,-.01,0xffcb37);
  for(let z=-320;z< -233;z+=3) {
    patch(asphalt,GATE-7,z,14,3,-.01,0x52565a,.45);
    for(const side of [-1,1])patch(paint,GATE+side*6.6,z,.26,3,.01,RED);
    if(z%6===-2)patch(paint,GATE,z,.15,3,.015,WHITE);
    if(z===-320)patch(paint,GATE-7,z,14,.9,.03,RED);
  }
  const p=(x,z,h)=>corner(x,Math.max(junction(x),z),h+.025);
  for(let z=-320;z> -434;z-=3) {
    const lane=(x,w,h,col,d=3)=>{
      drive(h ? paint : asphalt,p(x,z,h),p(x+w,z,h),p(x+w,z-d,h),p(x,z-d,h),col,2,h?0:.45);
    };
    lane(GATE-7,14,0,0x52565a);
    for(const side of [-1,1])lane(GATE+side*6.6,.24,.024,WHITE);
    if(z%6===-2 && z> -422)lane(GATE,.15,.025,WHITE);
    if(z===-419)lane(GATE+.12,6.4,.025,WHITE,.35);
  }
  gravel.mount(group,'Brno • kačírek',false,material);
  asphalt.mount(group,'Brno • asfalt',false,material);
  paint.mount(group,'Brno • obrubníky a rošt',false,material);
}
