import { BoxGeometry, CanvasTexture, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PlaneGeometry, SRGBColorSpace, TorusGeometry } from 'three';
import { AUCTION } from './site.js';
import { LOT } from './road.js';

// The key ring, the windscreen sticker and the garage share the stamped
// number motif. Only assets made here are disposed, never car geometry.
export function props(parent) {
  const root = new Group(), assets = [];
  parent.add(root);
  function own(item) { assets.push(item); return item; }
  function put(g,m,x,y,z) {
    const obj = new Mesh(g,m);
    obj.position.set(x,y,z);
    root.add(obj);
    return obj;
  }
  function solid(w,h,d,x,y,z,color) {
    return put(own(new BoxGeometry(w,h,d)),own(new MeshStandardMaterial({color})),x,y,z);
  }
  function print(w,h,x,y,z,draw) {
    const canvas = document.createElement('canvas');
    canvas.width=512;
    canvas.height=Math.round(512*h/w);
    draw(canvas.getContext('2d'),canvas.height);
    const map = own(new CanvasTexture(canvas));
    map.colorSpace=SRGBColorSpace;
    return put(own(new PlaneGeometry(w,h)),own(new MeshBasicMaterial({map})),x,y,z);
  }
  function ticket(number,w) {
    return print(w,w*.66,0,0,0,(g,h)=>{
      g.fillStyle='#ffcb1b';
      g.fillRect(0,0,512,h);
      g.fillStyle='#171918';
      g.fillRect(10,10,492,64);
      g.textAlign='center';
      g.font='bold 40px sans-serif';
      g.fillStyle='#ffde48';
      g.fillText('P R A H A    /    A',256,58);
      g.fillStyle='#171918';
      g.font='900 260px sans-serif';
      g.fillText(String(number),252,291);
      for (let k=0;k<76;k++) g.fillRect(29+6*k,h-32,1+(k*7%5),20);
    });
  }
  return {
    root,
    glass() {
      const tag = ticket(LOT,.34);
      tag.position.set(.387,1.097,-.367);
      tag.rotation.set(-.86,Math.PI,0,'YXZ');
    },
    keys(number) {
      // The driver takes the keys on departure. The pair of diagonal
      // stripes still distinguishes this fleet from ordinary D11 traffic.
      print(2.12,.34,0,2.49,3.735,(g,h)=>{
        g.fillStyle='#192330';
        g.fillRect(0,0,512,h);
        for(const x of [18,77,343,402]) {
          g.fillStyle='#ffcb1b';
          g.beginPath(); g.moveTo(x,74); g.lineTo(x+43,74);
          g.lineTo(x+84,8); g.lineTo(x+41,8); g.fill();
        }
        g.fillStyle='#f9f1d8'; g.font='900 58px sans-serif'; g.textAlign='center';
        g.fillText('A',256,61);
      });
      const hook=new Group();
      root.add(hook);
      hook.position.set(.34,1.76,3.8);
      const from=root.children.length;
      const steel=own(new MeshStandardMaterial({color:0xa7b0b6,roughness:.36,metalness:.45}));
      solid(.028,.22,.11,0,.148,-.045,0x44484a);
      put(own(new TorusGeometry(.059,.009,6,22)),steel,0,0,.028);
      solid(.064,.094,.035,-.054,-.082,.041,0x25272a).rotation.z=-.42;
      solid(.024,.121,.011,-.102,-.174,.04,0xc0c9d2).rotation.z=-.42;
      solid(.24,.16,.017,.103,-.136,.069,0xbe8219).rotation.z=.15;
      const tag=ticket(number,.237);
      tag.position.set(.103,-.136,.079);
      tag.rotation.z=.15;
      hook.add(...root.children.slice(from));
      return hook;
    },
    gate(y) {
      root.position.set(-83714.31,y,-8259.35);
      root.rotation.y=AUCTION.h;
      solid(5.4,3.92,.17,0,1.96,0,0x202226);
      for (const x of [-2.56,2.56]) solid(.17,3.9,.26,x,1.95,.09,0x666969);
      print(4.87,3.2,0,1.61,.12,(g,h)=>{
        g.fillStyle='#434b50'; g.fillRect(0,0,512,h);
        for (let i=0;i<h;i+=9) {
          g.fillStyle='#1f262b'; g.fillRect(0,i,512,2);
          g.fillStyle='#677075'; g.fillRect(0,i+2,512,1);
        }
        g.fillStyle='#24282a'; g.fillRect(178,88,156,106);
        g.fillStyle='#ffcf22'; g.font='bold 92px sans-serif'; g.fillText('−1',197,172);
        g.fillRect(0,h-19,512,19);
        for(let i=0;i<512;i+=42) {
          g.fillStyle='#202326';
          g.beginPath(); g.moveTo(i,h-19); g.lineTo(i+20,h-19);
          g.lineTo(i,h); g.lineTo(i-20,h); g.fill();
        }
      });
      print(4.88,.5,0,3.53,.145,(g,h)=>{
        g.fillStyle='#ffce27'; g.fillRect(0,0,512,h);
        g.font='bold 31px sans-serif'; g.fillStyle='#171c24'; g.textAlign='center';
        g.fillText('DRAŽBA   /   PŘÍJEM VOZŮ',256,37);
      });
    },
    dispose() {
      root.removeFromParent();
      for (const item of assets) item.dispose();
      assets.length=0;
    },
  };
}
