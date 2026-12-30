import { CanvasTexture, SRGBColorSpace } from 'three';
import { PRICE, kc } from '../../prices.js';
import { charge } from '../../playrules.js';
import { strapPrice } from '../tie-downs.js';

const css=n=>'#'+n.toString(16).padStart(6,'0');
const price=n=>n ? kc(n) : 'ZDARMA';
const ink='#152027', paper='#fffcf2', amber='#ffac32';

// All of the light boxes, packs, shelf tickets and screens in one draw.
export function fuelArt(chain) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1024;
  const g=canvas.getContext('2d'), tiles={};
  const bg=css(chain.sign.bg), fg=css(chain.sign.fg);
  function tile(id,x,y,w,h,paint) {
    tiles[id]=[(x+2)/1024,1-(y+h-2)/1024,(x+w-2)/1024,1-(y+2)/1024];
    g.save(); g.translate(x,y);
    g.beginPath(); g.rect(0,0,w,h); g.clip();
    paint(w,h); g.restore();
  }
  function rect(c,x,y,w,h) { g.fillStyle=c; g.fillRect(x,y,w,h); }
  function text(s,x,y,size,c,max=1000,align='center') {
    g.font='900 '+size+'px Arial, sans-serif';
    g.textBaseline='middle'; g.textAlign=align; g.fillStyle=c;
    g.fillText(s,x,y,max);
  }
  tile('auto',0,0,1024,128,(w,h)=>{
    rect(ink,0,0,w,h); rect(amber,0,0,124,h);
    text('01',62,67,77,ink);
    text('AUTODOPLŇKY',572,67,86,paper,815);
  });
  tile('price',0,128,1024,96,(w,h)=>{
    rect(paper,0,0,w,h); rect(amber,755,0,269,h);
    text('Upínací popruhy s ráčnou',24,51,55,ink,706,'left');
    text(price(strapPrice()),891,51,61,ink,235);
  });
  for (const [i,id,word,c,d] of [
    [0,'cash','POKLADNA',bg,fg],[1,'cafe',chain.cafe,'#372720','#ffdfb5'],
    [2,'drinks','CHLAZENÉ NÁPOJE','#143d54','#e5fbff'],[3,'snacks','NA CESTU',ink,paper],
  ]) tile(id,i%2*512,224+Math.floor(i/2)*100,512,100,(w,h)=>{
    rect(c,0,0,w,h); text(word,w/2,53,65,d,455);
  });
  tile('menu',0,424,512,272,(w,h)=>{
    rect(ink,0,0,w,h); rect('#344549',20,73,472,2);
    text('RYCHLÉ OBČERSTVENÍ',24,40,36,amber,461,'left');
    PRICE.shop.forEach((g,i)=>{
      text(g.name,28,110+i*60,29,paper,317,'left');
      text(price(charge(g.price)),486,110+i*60,29,paper,132,'right');
    });
  });
  tile('pin',512,424,256,144,(w,h)=>{
    rect('#10232a',0,0,w,h); text('PLATBA KARTOU',128,36,24,paper,239);
    text('Přiložte kartu',128,100,29,'#80eac6',238);
  });
  tile('espresso',768,424,256,144,(w,h)=>{
    rect('#251611',0,0,w,h);
    for(let i=0;i<3;i++) {
      const x=48+80*i;
      rect('#eab788',x-24,45,48,38);rect(paper,x-27,39,54,8);rect(paper,x-28,86,56,4);
      text(['Espresso','Lungo','Latte'][i],x,115,15,paper,70);
    }
  });
  tile('pack',512,568,512,128,(w,h)=>{
    rect(ink,0,0,w,h);rect(amber,400,0,112,128);
    text('POPRUHY',201,49,68,paper,368);text('RÁČNA    /    2 KUSY',201,99,29,amber);
    text('5 m',456,66,46,ink,97);
  });
  for (let i=0;i<8;i++) tile('pack'+i,i*128,696,128,196,(w,h)=>{
    const colour=['#a22426','#367542','#f2ac24','#0b6076','#7c283c','#5a3423','#ce6732','#284a86'][i];
    rect(colour,0,0,w,h);
    for(let j=0;j<20;j++)rect('#ffffff20',6*j,4,3,h-8);
    rect(ink,2,43,w-4,56);
    text(['CHIPS','KŘUP','SÝR','SŮL','MIX','ČOKO','NUTS','MÁK'][i],64,72,37,paper,114);
    for(let j=0;j<5;j++) {
      g.fillStyle=j%2 ? '#f6c469' : '#f5da9a'; g.beginPath();
      g.ellipse(32+16*j,129+13*Math.sin(j),20,12,j,0,2*Math.PI); g.fill();
    }
    text(i%2 ? 'PEČENÉ' : 'KŘUPAVÉ',64,171,15,paper);
  });
  tile('aisle',0,892,640,132,(w,h)=>{
    rect(ink,0,0,w,h);rect(amber,0,0,104,h);
    text('01',52,69,62,ink);text('POPRUHY',374,68,87,paper,470);
  });
  tile('open',640,892,384,132,(w,h)=>{
    rect(bg,0,0,w,h);text('NONSTOP',192,69,68,fg,342);
  });
  const texture=new CanvasTexture(canvas);
  texture.colorSpace=SRGBColorSpace; texture.anisotropy=4;
  return {label:chain.label,tiles,texture};
}
