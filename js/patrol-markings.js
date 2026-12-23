import * as THREE from 'three';
import { Soup, drape, rect } from './carbody.js';
import { bonnetStar } from './police-emblem.js';

const BLUE = '#075bc3', YELLOW = '#e4fb20', BLACK = '#161a20';
const scale = 440, sideH = 336;
const hood = [16,704,650,304], rear = [722,706,866,302], bumper = [1620,730,396,80];

function text(g,label,x,y,size,color,width) {
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'bold '+size+'px Arial, sans-serif';
  g.fillText(label,x,y,width);
}

function stripe(g, x,y,w,h,skew, color) {
  g.beginPath();
  g.moveTo(x,y); g.lineTo(x+w,y); g.lineTo(x+w+skew,y+h); g.lineTo(x+skew,y+h);
  g.closePath();
  g.fillStyle=color;
  g.fill();
}

// Draw towards the tail on each flank. Reverse only the lettering where
// needed so the two arrays of diagonal blocks lean the same way on the car.
function flank(g, right) {
  g.save();
  g.translate(0,right ? sideH : 0);
  const u = z => (z+2.25)*scale;
  const band = 58;
  g.fillStyle=BLUE;
  g.fillRect(u(-1.53),14,u(2.34)-u(-1.53),band);
  for (let k=0;k<4;k++) stripe(g,u(-2.2)+k*77,14,73,band,-10,k%2 ? BLUE : YELLOW);
  for (let k=0;k<2;k++) stripe(g,u(-2.2)+k*77,77,73,148,34,k ? YELLOW : BLUE);
  for (let k=0;k<5;k++) {
    const x = u(.67) + k*72, color=k%2 ? YELLOW : BLUE;
    stripe(g,x,14,68,band,-24,color);
    stripe(g,x-26,77,68,222,-92,color);
  }
  g.clearRect(u(.33),0,3,sideH);
  g.clearRect(u(-.695),0,3,sideH);
  // Narrow borders catch the light independently of the dark body paint.
  g.fillStyle='#82c7ef'; g.fillRect(u(-1.49),14,u(2.335)-u(-1.49),2);
  g.save();
  g.translate(u(-.296),0); g.scale(right?-1:1,1);
  text(g,'POMÁHAT A CHRÁNIT',right?8:-8,43,30,'#f9fcff',260);
  text(g,'POLICIE',(right?-1:1)*51,154,111,BLACK,386);
  g.restore();
  g.save(); g.translate(u(1.848),44); g.scale(right?-1:1,1);
  text(g,'158',18,1,44,'#ffffff',87);
  g.lineWidth=3;g.strokeStyle='white';g.beginPath();g.arc(-48,0,18,0,2*Math.PI);g.stroke();
  g.translate(-48,0);g.rotate(.48);g.fillStyle='white';
  g.fillRect(-6,-11,6,22);g.fillRect(-6,-12,11,6);g.fillRect(-6,6,11,6);
  g.restore();
  g.restore();
}

function atlas() {
  if(typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width=2048; canvas.height=1024;
  const g=canvas.getContext('2d');
  if(!g) return null;
  flank(g,false); flank(g,true);
  g.save();
  g.translate(hood[0]+hood[2]/2,hood[1]);
  // The bonnet is seen foreshortened from eye level.
  g.scale(1,.75);
  bonnetStar(g,0,122,91);
  text(g,'POLICIE',0,306,134,BLACK,550);
  g.restore();

  g.save();g.translate(rear[0],rear[1]);
  // The plate and badge lie in a gap in the top two strips.
  g.fillStyle=BLUE;
  g.fillRect(59,12,203,58);g.fillRect(604,12,203,58);
  g.fillRect(59,73,196,82);g.fillRect(608,73,199,82);g.fillRect(59,159,748,47);
  for(let i=0;i<3;i++){
    const x=133+i*67, color=i%2 ? BLUE : YELLOW;
    stripe(g,x,12,63,58,-32,color);
    stripe(g,x-34,73,63,82,-45,color);
    stripe(g,x-81,159,63,47,-26,color);
  }
  text(g,'POLICIE',472,184,47,YELLOW,244);
  text(g,'E 04 158',433,262,44,BLACK,186);
  g.restore();
  g.save();g.translate(bumper[0]+bumper[2],bumper[1]);g.scale(-1,1);
  text(g,'E 04 158',198,40,78,BLACK,360);
  g.restore();
  const map=new THREE.CanvasTexture(canvas);
  map.flipY=false;
  map.anisotropy=8;
  map.colorSpace=THREE.SRGBColorSpace;
  return map;
}

// One shared draw for both flanks, bonnet, tailgate and call sign.
// Leave the lacquer in the gaps so the car's own reflections still move.
export function patrolMarkings(shape) {
  const soup=new Soup(), uv=[];
  function pixel(x,y) { uv.push(x/2048,y/1024); }
  for(const s of [-1,1]) {
    const n=86;
    let prev;
    for(let i=0;i<=n;i++) {
      const z=-2.201+4.553*i/n;
      const top=shape.fHi(z)-.025;
      let bottom=Math.max(.24,top-.736);
      for(const axle of shape.arches) {
        const d=z-axle, R=shape.R+.023;
        if(Math.abs(d)<R) bottom=Math.max(bottom,shape.wheelR+Math.sqrt(R*R-d*d));
      }
      const row=[];
      // Follow each fold of the shoulder. A regularly sampled grid cuts
      // through the sharp crease exactly where the door motto is printed.
      const ys=[top];
      for (let k=6;k>=2;k--) ys.push(Math.max(bottom,shape.edgeAt(z,k)[1]));
      ys.push(bottom);
      for(let j=0;j<ys.length;j++) {
        const y=ys[j];
        row.push(soup.v(s*(shape.halfAt(z,y)+.0075),y,z));
        pixel((z+2.25)*scale,(s>0?sideH:0)+(top-y)*scale);
        if(prev && j) soup.quad(prev[j-1],prev[j],row[j],row[j-1],s,0,0);
      }
      prev=row;
    }
  }
  function panel(view,x0,y0,x1,y1,[x,y,w,h]) {
    const first=soup.p.length;
    drape(soup,shape,view,rect(x0,y0,x1,y1),null,{eps:.006,h:.072,hu:.064});
    for(let k=first;k<soup.p.length;k+=3) {
      const u=(soup.p[k]-x0)/(x1-x0), v=(soup.p[k+(view==='top'?2:1)]-y0)/(y1-y0);
      pixel(x+w*(view==='rear'?u:1-u),y+h*(1-v));
    }
  }
  panel('top',-.72,-2.115,.72,-.922,hood);
  panel('rear',-.641,.443,.641,.973,rear);
  panel('front',-.722,.505,-.484,.584,bumper);
  const livery=soup.warp(shape.warp).build();
  livery.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  const map=atlas();
  const liveryMat=new THREE.MeshStandardMaterial({
    map, visible:!!map, alphaTest:.39, roughness:.39, metalness:.06,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
  });
  return {livery,liveryMat};
}
