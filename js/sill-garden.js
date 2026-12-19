// Four small cutouts go in unused colour space of row 0. Columns 2..5
// otherwise only name styles in the independent roof atlas. The centre pin
// stays untouched. Render through the existing instanced shell.
import { ATLAS_N, ATLAS_M, ATLAS_PX, rnd } from './typologycells.js';
const w=ATLAS_PX/ATLAS_N, h=ATLAS_PX/ATLAS_M;
export const leavesUV = Array.from({length:4},(_,j)=>[
  ((2+j)*w+8)/ATLAS_PX,1-174/ATLAS_PX,((3+j)*w-8)/ATLAS_PX,1-86/ATLAS_PX
]);

export function paintGardens(g,m) {
  for(let j=0;j<4;j++) {
    let count=1;
    const random=()=>rnd(842+j,++count);
    const leaf=(x,y,r,d,a,color)=>{
      for(const c of [g,m]) {
        c.fillStyle=c===m?'#fff':color;
        c.beginPath();c.ellipse(x,y,r,d,a,0,Math.PI*2);c.fill();
      }
    };
    for(const c of [g,m]){
      c.save(); c.translate((2+j)*w,0);
      c.fillStyle=c===g?'#477035':'#000';
      c.fillRect(0,0,w,h);
    }
    const petals=[['#f5e5bb','#f9f0e2'],['#dc3030','#fc6741'],['#ad2955','#f4647a'],['#866cbb','#c6abeb']][j];
    const greens=['#20441d','#305325','#416331','#487135','#527e40','#799a51','#89ad5b'];
    for(let i=0;i<32;i++) {
      const x=26+204*random(), y=114+random()*39;
      for(let k=0;k<15;k++) {
        const f=random(), a=random()*6.28, r=13*random();
        leaf(x+r*Math.sin(a),y+r*Math.cos(a),3+f*6,2+random()*3,a,
          greens[Math.min(6,Math.floor(4*random()+Math.max(0,3-(y-114)*.08)))]);
      }
      if(random()<(j===3 ? .34:.65)){
        for(let k=0;k<14;k++) {
          const a=k*2.4,r=Math.sqrt(k)*1.8;
          leaf(x+Math.cos(a)*r,y+Math.sin(a)*r-6,1+random()*2.2,2,a,petals[k%2]);
        }
      }
    }
    g.restore();m.restore();
  }
}
