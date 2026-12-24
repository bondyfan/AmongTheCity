import { terrace } from './terrace.js';
import { apron, stripX, stripY } from './site.js';

export function grounds(k) {
  const {box}=k;
  landscape(k);
  terrace(k);
  box(apron.x,-.225,apron.z,apron.width,.378,apron.length,0xa89b90,'paver',[0,apron.yaw,0]);
  box(-4.89,-.134,8.4,25.24,.218,8.4,0xa89b90,'paver');
  box(1.25,-.134,2.1,12.9,.218,4.2,0xab9d96,'paver');
  box(-10.22,-.134,-13.6,9.54,.218,5.2,0x8c8580,'paver');
  const angle=Math.atan(.073);
  for(let i=0;i<14;i++){
    const z=-17.5-i*3,x=stripX(z),y=stripY(z);
    box(x,y-.005,z,6.72,.218,3.04,0x8b8582,'paver',[angle,0,0]);
    box(x+3.26,y+.1,z,.17,.22,3.05,0xbfb8ab,'flat',[angle,0,0]);
  }
  for(let i=0;i<12;i++){
    const z=-23.63-i*2.744, x=stripX(z);
    box(x,stripY(z)+.123,z,5.47,.018,.095,0xf3ebd7,'flat',[angle,-.063,0]);
  }
}

function landscape(k) {
  const {box,block,rod,part,solid,label}=k;
  const wall=0xc6a981, posts=0x624333;
  // Low stone garden wall and planted terraces on the sides of the grand stair.
  for(const [a,b] of [[-11.2,-8.7],[-5.9,4.2]]){
    box(-11.49,.46,(a+b)/2,4.27,1.22,b-a,0x706344,'wall');
    block(-13.89,-13.6,-.18,1.14,a,b,wall,'paver');
    block(-13.64,-9.3,-.17,1.14,a,a+.18,wall);
    block(-13.64,-9.3,-.17,1.14,b-.18,b,wall);
    solid(-13.6,-9.29,0,1.56,a,b);
    for(let i=0;i<Math.floor(b-a);i++){
      const z=a+.52+i;
      part('leaf','flat',i%2?0x486026:0x395022,-13.34,1.2,z,1.55,1.24,1.47);
      for(let j=0;j<6;j++)part('leaf','flat',j%3?0x678034:0x93a356,-13.81,1+.32*Math.sin(i+j),z+j*.148-.37,.58,.41,.42);
    }
  }
  box(-7.3,1.41,4.22,2.22,2.93,.077,0x593b2b,'wood');
  for(let i=0;i<17;i++)box(-8.34+i*.13,1.41,4.282,.05,2.88,.075,0x81533a);
  box(-7.3,2.88,4.4,2.6,.143,.56,posts);
  // Clipped lawn and paving below the pool glazing.
  box(21.86,-.122,13.29,13.45,.18,4.83,0x9a6651,'paver');
  box(21.94,-.101,17.74,28.76,.083,3.79,0x557c3b,'lawn');
  box(11.45,-.101,11.56,7.3,.083,8.52,0x547b37,'lawn');
  box(32.75,-.101,13.25,8.33,.083,5.08,0x547539,'lawn');
  for(const x of [30.61,35,39.17])box(x,-.097,-1.69,3.67,.1,18.86,0x687a36,'lawn');
  box(35,-.087,-3.93,2.24,.104,18.05,0xb2a290,'paver');
  for(const x of [33.21,36.78])for(const z of [-2.4,1.3,4.8]){
    box(x,.16,z,.72,.44,2.45,0x795b43,'wood');
    for(let i=0;i<5;i++)part('leaf','flat',i%2?0x486f2d:0x70863e,x,.53,z-.98+i*.5,.92,.72,.78);
    solid(x-.38,x+.38,0,.8,z-1.25,z+1.25);
  }
  for(let i=0;i<10;i++) {
    // Individual capped masonry steps in the retaining wall towards the pavilion.
    const x=29.18+.75*i, h=1.67+.12*i;
    block(x,x+.76,-.15,h,11.08,11.56,wall,'paver');
    box(x+.38,h,11.32,.81,.099,.6,0x987049);
    box(x+.38,h+.56,11.32,.75,1.11,.1,posts,'wood');
  }
  for(const [x,z] of [[16.4,12.1],[28.45,12],[34,14],[6.68,13.24],[-6.3,13.27],[-9.84,5.06],[33.49,6.34]]) {
    rod([x,-.12,z],[x,.84,z],.112,0x312c29);
    rod([x,.72,z],[x,.98,z],.153,0xffd998,'lamp');
    rod([x,.96,z],[x,1.02,z],.21,posts);
    solid(x-.075,x+.075,-.12,1.02,z-.075,z+.075);
  }
  for(const [x,z,y] of [[-6.82,-16.85,.02],[-4.34,-56.6,2.96],[7.46,12.45,0]]) {
    rod([x,y-.2,z],[x,y+2.22,z],.065,0x86867a);
    box(x,y+1.98,z,.082,.86,.75,0x74746b);
    label(x-.045,y+1.98,z,.74,.85,-Math.PI/2,(g,w,h)=>{
      g.fillStyle='white';g.fillRect(0,0,w,h);
      g.fillStyle='#17509a';g.fillRect(32,32,w-64,h-64);
      g.fillStyle='#fff';g.font='bold 900px Arial';g.textAlign='center';g.fillText('P',w/2,h*.775);
    });
    solid(x-.06,x+.06,y-.16,y+2.3,z-.06,z+.06);
  }
  for(let i=0;i<=3;i++) box(3.83,-.013,4.38+i*2.66,4.83,.019,.082,0xeae3cf);
  // Hinged timber gates parked against the garden boundaries, clear of the drive.
  for(const z of [4.57,12.41]){
    block(-13.98,-13.6,-.13,1.8,z-.21,z+.21,wall);
    box(-13.79,1.82,z,.52,.11,.52,posts);
    for(let i=0;i<26;i++)box(-13.44+i*.14,.83,z,.111,1.38,.064,posts,'wood');
    for(const y of [.37,1.22]) box(-11.68,y,z,3.54,.088,.09,posts);
    solid(-13.64,-9.88,0,1.5,z-.065,z+.065);
  }
}
