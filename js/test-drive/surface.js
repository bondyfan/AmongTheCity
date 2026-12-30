import { Batch, grain, WHITE, BLUE, RED } from './mesh.js';
import { GATE, WIDTH, junction } from './course.js';

export function surface(group,{height:y,course},isolated) {
  const field=new Batch(grain()), asphalt=new Batch(grain(true)), paint=new Batch();
  const grass=[0x83a559,0x829e50,0x77944b,0x869f57];
  const corner=(x,z,h)=>[x,y(x,z)+h,z];
  const patch=(batch,x,z,w,d,h,col)=>{
    batch.quad(corner(x,z,h),corner(x,z+d,h),corner(x+w,z+d,h),corner(x+w,z,h),
      col,z/12,x/12,(z+d)/12,(x+w)/12);
  };
  for(let x=-522;x<522;x+=9) for(let z=-355;z<355;z+=10) {
    const col=grass[Math.floor((x+522)/36)%grass.length];
    patch(field,x,z,9,10,-.23,col);
  }
  // An overseas client streams no Czech terrain. Continue the verge into
  // rolling fields past the fence so the gate does not open into the sky.
  if(isolated) {
    const palette=[0x88aa55,0xa6a14e,0x647d37,0x728632,0xa3a765];
    for(let i=-21;i<21;i++)for(let j=-19;j<19;j++) {
      if(Math.abs(i)<10 && Math.abs(j)<7)continue;
      const point=(i,j)=>{
        const x=i*48,z=j*48,a=Math.max(0,Math.abs(i)-11,Math.abs(j)-8);
        const hill=a*(2.5+2*Math.sin(i*.68+j*.33)+1.5*Math.cos(j*.8));
        return [x,y(x,z)-.48+hill,z];
      };
      const col=palette[(Math.floor((i+21)/4)+2*Math.floor((j+19)/4))%5];
      field.quad(point(i,j),point(i,j+1),point(i+1,j+1),point(i+1,j),col,0,0,4,4);
    }
  }
  function strip(batch,a,b,lo,hi,h,col) {
    const at=(p,n)=>corner(p.x+p.nx*n,p.z+p.nz*n,h);
    batch.quad(at(a,lo),at(a,hi),at(b,hi),at(b,lo),col,0,a.s/15.6,1,b.s/15.6);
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
          strip(field,a,b,sign*(WIDTH+5),sign*(WIDTH+12),-.095,0xd7b883);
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
  for(let x=-292;x<126;x+=5)for(let z=-235;z< -194;z+=5)patch(paint,x,z,5,5,-.06,0x666d72);
  for(let x=-215;x<21;x+=4)patch(paint,x,-224,.19,7,-.015,WHITE);
  patch(paint,-216,-227,245,.25,-.01,0xffcb37);
  for(let z=-320;z< -233;z+=3) {
    patch(paint,GATE-7,z,14,3,-.03,0x52565a);
    for(const side of [-1,1])patch(paint,GATE+side*6.6,z,.26,3,.01,RED);
    if(z%6===-2)patch(paint,GATE,z,.15,3,.015,WHITE);
    if(z===-320)patch(paint,GATE-7,z,14,.9,.03,RED);
  }
  const p=(x,z,h)=>corner(x,Math.max(junction(x),z),.09+h);
  for(let z=-320;z> -434;z-=3) {
    const lane=(x,w,h,col,d=3)=>{
      paint.quad(p(x,z-d,h),p(x,z,h),p(x+w,z,h),p(x+w,z-d,h),col);
    };
    lane(GATE-7,14,0,0x52565a);
    for(const side of [-1,1])lane(GATE+side*6.6,.24,.024,WHITE);
    if(z%6===-2 && z> -422)lane(GATE,.15,.025,WHITE);
    if(z===-419)lane(GATE+.12,6.4,.025,WHITE,.35);
  }
  field.mount(group,'Brno • travnaté pásy a kačírek');
  asphalt.mount(group,'Brno • asfalt');
  paint.mount(group,'Brno • obrubníky a rošt');
}
