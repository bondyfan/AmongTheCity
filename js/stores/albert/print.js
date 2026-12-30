import * as T from 'three';
import { albertMark } from './mark.js';
import { DEPT_NAME, goodsOf, priceAt } from '../catalog.js';

const dark='#20242a', milk='#fffae9', yellow='#ffda35', leaf='#599637';
const script='italic bold 78px "Brush Script MT", Georgia, serif';
let cached;

// A single shared print sheet for all branches. A label's price is computed
// by the same function as the player's bill. Independent of local save state.
export function albertPrint() {
  if(cached)return cached;
  const canvas=document.createElement('canvas'), tiles={};
  canvas.width=2048;canvas.height=1536;
  const g=canvas.getContext('2d');
  let i=0;
  function card(id,bg,draw) {
    const x=i%4*512, y=Math.floor(i/4)*128;i++;
    if(y>=canvas.height)throw Error('Albert sign atlas full');
    tiles[id]=[(x+2)/canvas.width,1-(y+126)/canvas.height,(x+510)/canvas.width,1-(y+2)/canvas.height];
    g.save();g.translate(x,y);
    g.beginPath();g.rect(0,0,512,128);g.clip();
    g.fillStyle=bg;g.fillRect(0,0,512,128);
    g.textBaseline='middle';g.textAlign='center';
    draw();g.restore();
  }
  function text(word,x,y,w,font,fill=milk) {
    g.font=typeof font==='number'?'bold '+font+'px Arial, sans-serif':font;
    g.fillStyle=fill;g.fillText(word,x,y,w);
  }
  function bar(x,y,w,h,fill) {g.fillStyle=fill;g.fillRect(x,y,w,h);}
  function ellipse(x,y,w,h,r,fill) {
    g.beginPath();g.ellipse(x,y,w,h,r,0,Math.PI*2);g.fillStyle=fill;g.fill();
  }
  function fruit(x,y,c,size) {
    const grad=g.createRadialGradient(x-.32*size,y-.38*size,2,x,y,size);
    grad.addColorStop(0,'#ffec99');grad.addColorStop(.28,c);grad.addColorStop(1,'#99351d');
    ellipse(x,y,size,size*.94,.1,grad);
    ellipse(x+size*.35,y-size*.89,.48*size,.19*size,-.44,leaf);
  }
  for(const [id,title] of Object.entries(DEPT_NAME)) {
    if(id==='produce'||id==='bakery')continue;
    card(id,dark,()=>{
      bar(99,18,3,92,'#96cc49');
      albertMark(g,10,40,77,43,'white');
      text(title,301,65,363,46);
    });
  }
  function chalk(id,word,kicker,light=false) {
    card(id,light?'#f6e5c4':dark,()=>{
      const ink=light?'#1e2b23':milk;
      bar(30,25,74,2,ink);bar(408,25,74,2,ink);
      text(kicker,256,26,288,21,ink);
      text(word,256,78,452,script,ink);
      bar(187,116,138,2,ink);
    });
  }
  chalk('trznice','Tržnice','OVOCE A ZELENINA',true);
  chalk('bakery','Pekařství','U ALBERTA');
  chalk('fresh','Mléčná farma','ČERSTVĚ U ALBERTA');
  chalk('deli','Lahůdky','U ALBERTA');
  card('bread',dark,()=>{
    for(let i=0;i<6;i++) {
      const x=22+92*i;
      ellipse(x,64,32,93,.59,'#763714');
      ellipse(x,61,28,90,.59,'#de9238');
      for(let j=-1;j<3;j++)ellipse(x-j*18,53+j*30,20,5,-.31,'#ffdaa1');
    }
  });
  card('orchard',dark,()=>{
    for(let i=0;i<11;i++)fruit(10+i*51,i%2?89:43,['#df4321','#e9a225','#95b128'][i%3],38+i%3*8);
  });
  card('bio','#487f38',()=>{
    for(let i=0;i<5;i++)ellipse(48+101*i,25,61,22,-.48,'#578e46');
    text('Zdravě',256,53,332,script);text('S ALBERTEM',256,103,263,22);
  });
  for (const [id,label,by] of [['tills','Pokladny','↓'],['express','Samoobslužné pokladny','↓'],['entry','Vítejte v Albertu','↑'],['exit','Děkujeme za nákup','↑']]) {
    card(id,dark,()=>{
      text(by,52,61,82,81,yellow);text(label,292,64,401,47);
      bar(0,119,512,9,'#86bf3f');
    });
  }
  for(let i=1;i<=10;i++)card('lane'+i,'#182125',()=>{
    bar(0,0,23,128,yellow);text(i,256,67,280,110);
  });
  card('scan','#f0f3f1',()=>{
    albertMark(g,28,19,161,88);
    bar(218,22,4,86,leaf);
    text('Naskenujte',361,44,240,41,dark);text('zboží',361,88,243,40,dark);
  });
  card('welcome','#23282b',()=>albertMark(g,149,7,213,114,'white'));
  for(const dept of ['produce','bakery']) {
    goodsOf(dept).forEach(({name,id},i)=>card(id,i%2?milk:yellow,()=>{
      const price=priceAt('albert',goodsOf(dept)[i]).toFixed(2).replace('.',',');
      text(name,142,50,251,36,dark);text('albert',139,96,152,25,'#0076b9');
      text(price,387,66,214,78,dark);
    }));
  }
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
  return cached={tiles,texture,label:'Albert'};
}
