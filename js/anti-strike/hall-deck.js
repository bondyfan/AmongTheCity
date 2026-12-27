import * as T from 'three';
import { APPROACH, STAFF, STATIONS } from './hall-site.js';

// Baked pools under the strip lights keep the expansion joints and routes
// readable also when the city renderer culls distant interior lights.
export function deck(parent) {
  const tile=document.createElement('canvas'),s=40;
  tile.width=28*s;tile.height=36*s;
  const c=tile.getContext('2d');
  c.scale(s,s);c.translate(14,-110);
  let seed=980;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function paint(col,x,z,w,d){c.fillStyle=col;c.fillRect(x,z,w,d);}
  function pool(x,z,r,col) {
    const g=c.createRadialGradient(x,z,0,x,z,r);
    g.addColorStop(0,col);g.addColorStop(1,'#111f2600');
    paint(g,x-r,z-r,r*2,r*2);
  }
  paint('#243640',-14,110,28,36);
  for(let z=110;z<146;z+=2)for(let x=-14;x<14;x+=2) {
    paint('#93aab6',x+.025,z+.025,1.96,1.96);
    paint(['#52656e','#50626a','#4d616b','#54666e'][Math.floor(4*random())],x+.048,z+.048,1.94,1.94);
    for(const a of [.13,1.88])for(const b of [.13,1.88])paint('#25353c',x+a,z+b,.04,.04);
  }
  for(const z of [119,126,133,141])for(const x of [-7,0,7])pool(x,z,6,'#ddf5ff70');
  for(const d of [-1,1]) {
    const x=d*9;
    paint('#29373c',x-.15,110,.3,36);
    for(let i=110;i<146;i+=.1)paint('#819198',x-.135,i,.27,.044);
    paint('#c5d6d7',d*2-.08,119,.16,27);
    paint('#ee884b',d*2.2-.04,119,.08,27);
    for(let z=121;z<146;z+=3) {
      c.save();c.translate(0,z);c.rotate(d*.51);
      paint('#f4b77a',d<0?-.75:0,-.08,.75,.16);c.restore();
    }
    const a=4*d;
    pool(a,135.5,2.1,'#00121def');
    paint('#233540',a-.96,135,1.92,1.45);
    paint('#ff9958',a-1,138,2,.08);
    for(let i=0;i<8;i++)paint('#ff9958',a-1+i*.26,137.83,.12,.1);
  }
  for(const [x,z] of STAFF)pool(x,z,.65,'#081118df');
  for(const x of STATIONS) {
    pool(x,114,1.3,'#0e1c21ff');
    paint('#193c46',x-.81,114.7,1.62,2.1);
    c.beginPath();c.arc(x,115.76,.66,0,Math.PI*2);c.lineWidth=.055;c.strokeStyle='#7eddda';c.stroke();
    for(const d of [-1,1])paint('#86bfc1',x+d*.16-.057,115.58,.114,.34);
  }
  for(let i=0;i<63000;i++)paint(i%2?'#ffffff14':'#10131622',random()*28-14,110+random()*36,.012+random()*.045,.026);
  for(const z of [130,145.5]){
    paint('#22343b',-2.42,z-.22,4.84,.44);
    for(let i=-2.3;i<2.4;i+=.14)paint('#789299',i,z-.18,.06,.36);
  }
  const map=new T.CanvasTexture(tile);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const plane=new T.Mesh(new T.PlaneGeometry(28,36),new T.MeshBasicMaterial({map,toneMapped:false}));
  plane.name='Dilatace a vodicí pásy';plane.rotation.x=-Math.PI/2;plane.position.set(0,0,128);
  parent.add(plane);
}

export function foundation(box,lit) {
  // A solid foundation continues below the coloured finish and all the way
  // under the projected city. The same profile is sampled by hallFloor.
  box(0x465964,0,-.515,0,320,1,260);
  box(0x465964,0,-.515,138,28,1,16);
  for(let i=1;i<APPROACH.length;i++) {
    const [a,y]=APPROACH[i-1],[b,h,w]=APPROACH[i],rx=Math.atan2(y-h,b-a);
    const len=Math.hypot(y-h,b-a),z=(a+b)/2,mid=(y+h)/2;
    box(0x546a76,0,mid-.35*Math.cos(rx),z-.35*Math.sin(rx),2*w,.7,len,0,rx);
    for(const d of [-1,1]) {
      lit(0x6ee5df,2*d,mid+.012,z,.065,.016,len,0,rx);
      box(0xe1dfc7,d*6,mid+.01,z,.12,.012,len,0,rx);
    }
    for(let j=1;j<6;j++)box(0x22343e,0,y+(h-y)*j/6+.003,a+(b-a)*j/6,2*w,.005,.028,0,rx);
  }
}
