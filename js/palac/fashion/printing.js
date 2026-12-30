import {profiles} from './profiles.js';
import { deferSheet } from '../../loading/mobile-sheet.js';

const ids=[...profiles.keys()];
const css=c=>'#'+c.toString(16).padStart(6,'0');

// One visit-local atlas. Upper rows hold fascia lettering and smaller
// department signs. Lower rows are cut-outs of stock on the far walls.
function printFashion(ctx){
  for(const [i,store] of [...profiles.values()].entries()){
    ctx.save();
    ctx.translate(i%4*512,Math.floor(i/4)*88);
    titles(ctx,store);
    ctx.restore();
    ctx.save();
    ctx.translate(i%8*256,1152+Math.floor(i/8)*128);
    ctx.beginPath();ctx.rect(0,0,256,128);ctx.clip();
    stock(ctx,store);
    ctx.restore();
  }
}
export function fashionSheet(k){
  if(k.materials&&!k.materials.fashionPrint){
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=2048;
    const map=new k.atlas.texture.constructor(canvas);
    if(!deferSheet(map,printFashion))printFashion(canvas.getContext('2d'));
    map.colorSpace=k.atlas.texture.colorSpace;
    map.anisotropy=4;
    const mat=k.materials.fashionPrint=k.materials.sign.clone();
    mat.map=map;
    mat.side=k.materials.light.side;
    k.lighting?.shop(mat,'fashionPrint');
    mat.addEventListener('dispose',()=>map.dispose());
  }
}
export function lettering(k,p,part){
  fashionSheet(k);
  const i=ids.indexOf(p.id),x=i%4*512,y=Math.floor(i/4)*88;
  const uv=(u,v,w,h)=>[(u+2)/2048,1-(v+h-2)/2048,(u+w-2)/2048,1-(v+2)/2048];
  if(part==='stock')return uv(i%8*256,1152+Math.floor(i/8)*128,256,128);
  return part==='title'?uv(x,y,512,60):uv(x,y+60,512,28);
}

function titles(c,p){
  const serif=['tailor','slats'].includes(p.portal)||p.id===120;
  const script=['script'].includes(p.portal)||[90,194,212].includes(p.id);
  c.fillStyle=css(p.panel);c.fillRect(0,0,512,88);
  c.fillStyle=css(p.ink);c.textAlign='center';c.textBaseline='middle';
  c.font=(script?'italic ':'')+(serif?'500 ':script?'900 ':'bold ')+'46px '+(serif||p.id===84?'Georgia,serif':'Arial,sans-serif');
  const text=p.title;
  const tracking=script?0:serif?6:p.portal==='monument'||p.id===94?7:1.5;
  const natural=[...text].reduce((sum,l)=>sum+c.measureText(l).width+tracking,0)-tracking;
  c.save();c.translate(256,31);
  c.scale(Math.min(1,478/natural),1);
  c.textAlign='left';
  let x=-natural/2;
  for(const ch of text){
    c.fillText(ch,x,0);
    if(script){c.lineWidth=1.1;c.strokeStyle=css(p.ink);c.strokeText(ch,x,0);}
    x+=c.measureText(ch).width+tracking;
  }
  c.restore();
  if(p.id===84||p.id===90){
    c.fillStyle=css(p.accent);
    c.beginPath();c.moveTo(193,54);c.quadraticCurveTo(232,48,316,52);
    c.lineTo(311,55);c.quadraticCurveTo(257,52,193,55);c.fill();
    if(p.id===90){c.fillStyle='#cf213b';c.fillRect(216,52,55,3);}
  }
  c.font='bold 18px Arial,sans-serif';c.fillStyle=css(p.ink);
  c.fillText(p.department,256,75,480);
}

// Orthographic stock for the walls beyond the freestanding 3D displays.
// Kept in the same draw as the lettering, even in the big anchor stores.
function stock(c,p){
  const rect=(x,y,w,h,col)=>{c.fillStyle=css(col);c.fillRect(x,y,w,h);};
  const line=(x,y,a,b,col,w=1)=>{
    c.strokeStyle=css(col);c.lineWidth=w;c.beginPath();c.moveTo(x,y);c.lineTo(a,b);c.stroke();
  };
  const col=i=>p.stock[(i+p.id)%p.stock.length];

  const grad=c.createLinearGradient(0,0,0,128);
  grad.addColorStop(0,css(p.wall));grad.addColorStop(.76,css(p.fixture));grad.addColorStop(1,'#383330');
  c.fillStyle=grad;c.fillRect(0,0,256,128);
  const shoes=p.range==='shoe',jewels=['gold','diamond','charms','bijou','watch'].includes(p.range);
  const beauty=['drugstore','botanic','perfume','makeup','soap','spa'].includes(p.range);
  if(shoes||jewels||beauty){
    const rows=jewels?2:4;
    for(let j=0;j<rows;j++){
      const y=4+(j+1)*118/rows;
      rect(0,y-1,256,3,p.fixture);rect(0,y-2,256,1,0xffeccd);
      if(shoes)for(let i=0;i<6;i++){
        const x=12+40*i;
        c.beginPath();c.moveTo(x,y-14);c.lineTo(x+11,y-12);c.lineTo(x+13,y-(j===1?24:16));
        c.lineTo(x+21,y-10);c.quadraticCurveTo(x+33,y-10,x+32,y-4);
        c.lineTo(x,y-4);c.closePath();c.fillStyle=css(col(i+j));c.fill();
        rect(x,y-5,32,3,0xe4ded6);line(x+9,y-7,x+15,y-11,0x827064,2);
      }
      if(beauty)for(let i=0;i<22;i++){
        const x=9+11*i,h=10+((i>>2)+j)%4*3;
        rect(x+2,y-6-h,5,5,p.ink);rect(x,y-2-h,9,h,col((i>>2)+j));
        rect(x+1,y-h+1,7,5,0xf5eddb);rect(x+1,y-h,1,h-3,0xffffff);
      }
      if(jewels)for(let i=0;i<6;i++){
        const x=28+i*40;
        rect(x-15,y-49,30,46,i%2?0x40343a:0xeee4dd);
        c.strokeStyle=css(col(i+j));c.lineWidth=1.7;
        c.beginPath();c.ellipse(x,y-30,10,16,0,0,Math.PI*2);c.stroke();
        rect(x-2,y-16,4,5,0xc99856);
      }
    }
  }else{
    rect(0,13,256,2,0x3e3936);
    for(let i=0;i<17;i++){
      const x=i*15-4,h=p.range==='gown'?103:p.range==='leather'?74:61+(i%3)*7;
      const fabric=col(Math.floor(i/4));
      line(x+11,14,x+11,23,0xe5d7b6,2);
      line(x,29,x+11,22,0xe2b686,3);line(x+11,22,x+26,29,0xe2b686,3);
      rect(x,30,26,h-7,fabric);
      line(x+1,30,x+23,24,fabric,8);line(x+3,32,x+1,h+20,0x333039,1);
      c.fillStyle='rgba(0,0,0,.19)';c.fillRect(x+4,30,5,h-7);
      line(x+10,29,x+6,42,p.ink,1.2);
    }
    if(p.range!=='gown')for(let i=0;i<6;i++)for(let j=0;j<4;j++){
      rect(4+i*42,104+j*5,38,4,col(i+j));
    }
  }
  rect(0,0,256,4,p.fixture);
  rect(0,4,256,2,0xfff0ca);
  rect(0,123,256,5,p.fixture);
}
