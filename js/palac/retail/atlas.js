import { pharmacyLabels,fascia,products,shelf } from './pharmacy-print.js';
import { menus,menu } from './menus.js';
import { units } from '../units.js';
import { tenants } from './catalog.js';
import { stock,graphics,drawGraphic,drawStock } from './art.js';
import { deferSheet } from '../../loading/mobile-sheet.js';

const paper=0xfffbef, ink=0x243043;
const sections=[
  ['OVOCE',0x33713e],['ZELENINA',0x336536],['PEČIVO',0x79412b],
  ['MLÉČNÉ VÝROBKY',0x266396],['MASO A UZENINY',0x8c3434],['MRAŽENÉ',0x297d9c],
  ['POTRAVINY'],['POKLADNY'],['Samoobslužné pokladny'],['VSTUP'],['NÁPOJE'],['LAHŮDKY'],
  ['01   Cereálie'],['02   Těstoviny'],['03   Konzervy'],['04   Sladkosti'],
  ['05   Voda'],['06   Limonády'],['07   Káva a čaj'],['08   Víno'],
  ['1'],['2'],['3'],['4'],['5'],['6'],
  ['KÁVA',0x49322c],['VÝDEJ',0x234f37],['OBJEDNÁVKY',0x24232b],
  ['CHLÉB',0x70422b],['BAGETY',0x70422b],['SLADKÉ',0x70422b],
  ['TV A AUDIO'],['POČÍTAČE'],['TELEFONY'],['VELKÉ SPOTŘEBIČE'],['MALÉ SPOTŘEBIČE'],
  ['BELETRIE',0x284239],['PRO DĚTI',0x284239],['NAUČNÁ',0x284239],['NOVINKY',0x284239],
  ['VLASY'],['ÚKLID'],['DĚTI'],['HYGIENA'],['RECEPTY',0x236847],['VOLNÝ PRODEJ',0x236847],
  ['STAVEBNICE',0xb3242b],['AUTA',0x137ca0],['PLYŠÁCI',0xd77125],['HRY',0x387d79],
  ['EUR   USD   GBP',0x112f54],['SÁL   01',0x1f1e25],['PROJEKCE',0x1c2931],
  ['INFORMACE',0x154673],['FITNESS',0x232728],['KARDIO',0x232728],
  ['BANKOMAT'],['18+',0x221e26],['SERVIS'],['FOTO'],['KINO',0x211b20],
];

export function style(t) {
  const [fit,line,title=t.name,bg=t.color,fg=paper,trim=bg]=tenants[t.id];
  return {fit,line,title:title??t.name,bg,fg,trim};
}

// A single immutable print sheet per Palác. Top 11 rows for the fasciae,
// then 14 shorter rows for directions and 10 rows of illustrations. Independent
// of Batch.atlas (already shared by the garage, lifts and fashion branch).
const css=n=>'#'+n.toString(16).padStart(6,'0');
export function printSheet(ctx){
  const items=new Map();
  let large=0,small=0,panels=0;
  function slot(key,col,row,w,h,draw,ratio=w/h){
    if(col+w>2048||row+h>2048||items.has(key))throw Error('Invalid print slot '+key);
    if(ctx){
      ctx.save();ctx.translate(col,row);ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();
      ratio=draw(ctx)??ratio;ctx.restore();
    }
    const half=Math.min(w/2-2,(h-4)*ratio/2);
    items.set(key,{ratio,uv:[(col+w/2-half)/2048,1-(row+h-2)/2048,(col+w/2+half)/2048,1-(row+2)/2048]});
  }
  function label(key,text,bg,fg,big=false,font='bold 25px Arial'){
    const w=big?256:170,h=big?48:36,n=big?large++:small++,cols=big?8:12;
    slot(key,n%cols*w,(big?0:528)+Math.floor(n/cols)*h,w,h,c=>{
      c.fillStyle=css(bg);c.fillRect(0,0,w,h);
      c.fillStyle=css(fg);c.textBaseline='middle';c.textAlign='center';c.font=font;
      c.fillText(text,w/2,h/2+1,w-12);
      return Math.min(w-4,c.measureText(text).width+12)/(h-4);
    });
  }
  for(const t of units)if(tenants[t.id]){
    const {fit,line,title,bg,fg}=style(t);
    const font=['wine','candles','lounge','market','books','tea','indian','espresso'].includes(fit)?
      'bold 36px Georgia, serif': ['hair','bakery','chicken','dhl'].includes(fit)?
      'italic bold 37px Arial':'bold 35px Arial';
    if(fit!=='pharmacy')label('brand'+t.id,title,bg,fg,true,font);
    label('line'+t.id,line,bg,fg);
  }
  for(const [name,bg=ink] of sections)label(name,name,bg,paper);
  pharmacyLabels(label);
  for(const key of [...Object.keys(stock),...graphics,...Object.keys(menus),...products]){
    const n=panels++;
    slot(key,n%8*256,1032+Math.floor(n/8)*101,256,101,c=>{
      if(products.includes(key))return shelf(c,products.indexOf(key));
      c.scale(1,101/120);
      if(stock[key])drawStock(c,stock[key]);
      else if(menus[key])menu(c,key);
      else drawGraphic(c,key);
    });
  }
  // Reserve the last three cells for the main entrance lettering.
  slot('brand131',1280,1941,768,101,fascia,5.72);
  if(large>88||small>168||panels>77)throw Error('Palác print sheet overflow');
  return items;
}

let layout;
export function sheet(k){
  if(!k.materials)return layout??=printSheet(null);
  if(!k.materials.retail){
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=2048;
    const items=printSheet(canvas.getContext('2d'));
    const map=new k.atlas.texture.constructor(canvas);
    deferSheet(map,printSheet,{painted:true});
    map.colorSpace=k.atlas.texture.colorSpace;map.anisotropy=4;
    const m=k.materials.retail=k.materials.sign.clone();
    m.map=map;m.addEventListener('dispose',()=>map.dispose());
    m.userData.prints=items;
    k.lighting?.shop(m,'retail');
  }
  return k.materials.retail.userData.prints;
}
