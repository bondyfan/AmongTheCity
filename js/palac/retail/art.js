// Original canvas illustrations. A shelf bay costs one face per side even
// when it contains a hundred individual spines, price cards or bottles.
const cool='496c94 7eb7c9 e7ece5 f9f4e5 6fac92 c6dedc';
const warm='e07843 edbb59 952d35 6e8c56 f2d797 e3be94';
const bright='e7354a f19b24 1da6b7 f9d435 7766c0 83bc40';
const muted='be8b6c 425553 924147 e3d6bd a99584 616371';
const paper='f2dfbc 406882 d7c6ac c05747 7d9a80 d9ae57';
// Drawing style, palette and small print. Each panel occupies 2 : 1.
export const stock={
  grain:['pack',warm,'Oves Müsli Kakao Rýže Mouka'],
  pantry:['jar',warm,'Med Džem Pesto Rajčata'],
  crisps:['bag',bright,'Sůl Chips Křupky Paprika'],
  pasta:['pack',paper,'Penne Rýže Fusilli Nudle'],
  dairy:['milk',cool,'MLÉKO Kefír Smetana'],
  meat:['tray','d47b75 a54039 e49f8a c36558 e6907b b64042'],
  deli:['tray','edc369 efdb92 e6a589 efd898 e07d72 ebc454'],
  frozen:['pack',cool,'Zmrzlina Ovoce Špenát'],
  water:['bottle',cool,'Aqua Voda'],
  soda:['bottle',bright,'Limo Cola Juice'],
  wine:['wine',muted,'Ryzlink Pinot Rosé'],
  bread:['loaf',warm], buns:['roll',warm],
  apples:['fruit','a2c540 c03c24 89b736 b92820 f5b638 dd4d25'],
  veg:['fruit','518c32 679534 a2b43c 3a742c 76a63c b1c841'],
  citrus:['fruit','ffad16 ed7512 f2ce35 f29b11 ee7814 f6bf1b'],
  tea:['tin',muted,'Čaj Assam Earl Sencha'],
  coffee:['bag',muted,'Espresso Arabica Káva'],
  roast:['bag',paper,'Brasil Peru Colombia'],
  whey:['tin','25272e 42454c 9b2732 353537 d5412b 292d32','WHEY PRO MIX'],
  soap:['pump',cool,'Balsam Aqua Sensitive'],
  clean:['bottle','3589aa eac148 ea7566 499a78 eee7cd e3eee5','Eco Gel Fresh'],
  baby:['pack',cool,'Baby Soft Junior'],
  meds:['flat',cool,'C   Zn Mg'],
  vitamins:['jar',warm,'C+ D3 Mg'],
  books:['spine',paper], novels:['spine',muted], kids:['spine',bright],
  paper:['flat',bright,'A4 A5 A6'], pens:['pens',bright],
  games:['game',bright,'Kvíz Cesta Pexeso ZOO'],
  toys:['game',bright,'AUTO VLÁČEK SET DŮM'],
  pets:['bag',paper,'Haf Mňau Granule'],
  linen:['fold',muted], towels:['fold',cool], fabric:['fold',bright],
  home:['vase',muted], pots:['pot',cool], bowls:['pot',warm],
  wax:['jar',muted,'Vanilka Bavlna Cedr'],
  press:['mag',paper,'DENÍK SPORT VÍKEND AUTO'],
  nails:['pump',bright], glasses:['lens',muted],
  cases:['case',bright], phones:['screen',cool], boxes:['flat',muted,'18+'],
  cards:['mag',cool,'HOKEJ LIGA LED'], lavender:['bag','c291cf d0b7dc 8f73af b0a5d2 b480c9 c4a4da'],
  cooler:['bottle',warm,'Fresh Juice'],
};

export function drawStock(c,[type,palette,words]){
  const colors=palette.split(' ').map(s=>'#'+s);
  const box=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h);};
  const oval=(x,y,w,h,col,a=0)=>{
    c.fillStyle=col;c.beginPath();c.ellipse(x,y,w,h,a,0,Math.PI*2);c.fill();
  };
  const ink='#262a32',ivory='#fff5df';
  if(type==='fruit'||type==='roll'||type==='loaf'){
    const loaf=type==='loaf',fruit=type==='fruit';
    box(0,0,256,120,fruit?'#3f4029':'#743d19');
    for(let j=0;j<6;j++)for(let i=0;i<(loaf?6:13);i++){
      const x=(i+.38+.26*(j%2))*(loaf?44:20),y=j*21+9;
      const w=loaf?21:10, a=.18*Math.sin(i*5+j);
      oval(x+2,y+3,w,10,'#221b1699',a);
      oval(x,y,w,10,fruit?colors[(i%4+j%2)%6]:j%2?'#d98734':'#efa749',a);
      if(fruit)oval(x-3,y-4,3,2,'#ffffff62',a);
      else for(const dx of loaf?[-11,0,11]:[0])oval(x+dx,y+dx*a,2,7,'#ffe39a',.5);
    }
    return;
  }
  const rows=type==='fold'||type==='flat'?6:type==='screen'||type==='case'?2:3;
  const cols=({spine:37,pens:32,fold:6,flat:10,lens:6,pot:7,vase:9,mag:9,game:7,tray:7,case:8,screen:8})[type]||13;
  const pitch=120/rows,step=256/cols;
  box(0,0,256,120,type==='lens'||type==='case'?'#d6d6d4':'#36353a');
  for(let j=0;j<rows;j++){
    const y=(j+1)*pitch-4;
    for(let i=0;i<cols;i++){
      const n=i*5+j*11,group=Math.floor(i/3)+j*2;
      const col=colors[(type==='spine'||type==='pens'||type==='case'?n:group)%6];
      const x=(i+.5)*step,w=step*.91,h=pitch*(.69+.15*((n%5)/4)),l=x-w/2;
      const print=words?.split(' ');
      c.save();c.translate(x,y);c.scale(w/20,h/30);
      switch(type){
        case 'lens':
          for(const s of [-1,1]){
            oval(s*4.5,-12,4,4,i%3===1?ink:col);
            oval(s*4.5,-12,3.2,3.1,i%3===1?'#353944':'#daedf4');
          }
          box(-2,-14,4,1,ink);box(-10,-15,20,.8,ink);break;
        case 'screen': case 'case':
          box(-8,-30,16,30,type==='screen'?ink:col);
          if(type==='screen'){
            box(-7,-28,14,26,col);oval(0,-12,6,8,'#547eba');oval(2,-10,5,6,'#83d1d9');
          }else{box(-7,-29,6,7,ink);oval(-4,-26,1.7,2,'#b7b5bb');}
          break;
        case 'spine': case 'pens':
          box(-9,-30,18,30,col);box(-8,-29,3,28,'#ffffff46');
          box(-8,-26,16,1,ivory);box(-7,-5,14,2,ink);
          if(type==='spine')box(-3,-22,6,12,ivory);break;
        case 'fold': case 'pot':
          box(-9,-24,18,24,type==='pot'?'#98a3aa':col);
          box(-9,-22,18,4,type==='pot'?ivory:'#ffffff55');
          if(type==='pot'){box(-10,-20,20,3,ink);box(-2,-28,4,4,ink);box(-8,-15,3,14,ivory);}
          break;
        case 'vase':
          oval(0,-10,8,10,col);box(-4,-27,8,17,col);oval(0,-27,5,1,ivory);oval(-4,-11,1,5,'#ffffff77');break;
        case 'wine': case 'pump': case 'bottle': case 'milk': {
          const glass=type==='wine'?'#303728':type==='milk'?ivory:col;
          box(-3,-29,6,10,glass);box(-4,-30,8,3,col);oval(0,-18,7,6,glass);
          box(-7,-18,14,18,glass);box(-7,-14,14,10,type==='milk'?col:ivory);
          if(type==='pump')box(-4,-30,12,2,ink);
          box(-6,-22,2,20,'#ffffff57');break;
        }
        case 'tray':
          box(-10,-29,20,29,ivory);box(-9,-27,18,25,col);
          for(let i=0;i<3;i++)oval(-4+4*i,-15,3,10,'#ffe3ba62',.35);
          box(1,-26,7,7,ivory);break;
        default:
          box(-10,-28,20,28,col);
          if(type==='jar'||type==='tin')box(-10,-30,20,4,ink);
          if(type==='bag')box(-10,-29,20,2,ivory);
          box(-9,-26,18,type==='mag'?6:3,ivory);
          if(type!=='flat')oval(0,-10,6,6,colors[(group+2)%6]);
          if(type==='game'){oval(-2,-9,5,6,ivory);oval(-3,-10,1,1,ink);}
          if(type==='mag')box(-9,-5,18,3,ink);
          box(-9,-24,2,22,'#ffffff55');box(6,-27,4,26,'#15151826');
      }
      c.restore();
      if(print){
        c.font='bold 5px sans-serif';c.textAlign='center';c.fillStyle=ink;
        c.fillText(print[group%print.length],x,y-h*(type==='mag'?.7:type==='flat'?.4:.27),w*.88);
      }
      if(i%3===0)box(l,y+1,9,2,i%2?'#ffcc30':ivory);
    }
    box(0,y,256,1,'#e3ded4');box(0,y+1,256,3,'#ebe7df55');
    box(0,y+4,256,3,'#15182444');
  }
}

// Wide displays, artwork, travel posters, menu illustrations and wayfinding.
export const graphics=['sea','sunset','landscape','night','console','board','food','bistro','city','motor','mirror','directory'];
export function drawGraphic(c,key){
  const box=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h);};
  const dot=(x,y,r,col)=>{c.beginPath();c.fillStyle=col;c.arc(x,y,r,0,Math.PI*2);c.fill();};
  const grad=c.createLinearGradient(0,0,40,120);
  const [a,b]=({sea:['#138ac2','#bbf0df'],sunset:['#955476','#ffd77b'],landscape:['#567ba5','#b7e0e0'],
    night:['#201e62','#bf64a2'],console:['#061626','#2c64af'],city:['#7e394c','#ef9066'],motor:['#242c35','#da4121'],
    mirror:['#8b999e','#e6e3dc']})[key]||['#343036','#272322'];
  grad.addColorStop(0,a);grad.addColorStop(1,b);box(0,0,256,120,grad);
  if(key==='mirror'){
    c.transform(1,0,-.3,1,60,0);box(0,0,26,120,'#ffffff50');box(33,0,7,120,'#ffffff50');return;
  }
  if(key==='directory'||key==='board'){
    for(let i=0;i<5;i++)for(let j=0;j<4;j++){
      box(7+i*50,6+j*28,42,19,['#fdcf52','#eb7253','#7bc5c4','#a7bc5f'][(i+3*j)%4]);
      if(key==='board'){box(6+i*50,8+j*28,43,15,'#213141');box(9+i*50,13+j*28,16,3,'#ffffff');}
    }
    return;
  }
  if(key==='food'||key==='bistro'){
    for(let i=0;i<3;i++){
      const x=43+i*85;
      dot(x,51,34,'#eeead7');dot(x,51,29,key==='food'?'#cc6923':'#9c542e');
      for(let j=0;j<13;j++)dot(x+18*Math.sin(j*3.6),51+17*Math.cos(j*7),7,['#f6d684','#6fa130','#e79729','#f1eecf'][j%4]);
      box(x-30,94,60,4,'#e3d2a4');box(x-20,103,40,2,'#ecd3a9');
    }
    return;
  }
  dot(key==='sea'?190:85,44,25,'#ffda96');
  for(let layer=0;layer<3;layer++)for(let x=0;x<256;x++){
    const y=60+layer*20+12*Math.sin(x*.054+layer)+7*Math.cos(x*.11);
    box(x,y,1,120,['#65396c','#34456b','#122447'][layer]);
  }
  if(key==='sea'||key==='sunset'||key==='landscape'){
    box(0,76,256,44,key==='sunset'?'#ad6478':'#1ba5b1');
    for(let i=0;i<25;i++)box(i*59%254,79+i*17%37,15,1,'#e2fbf3aa');
    for(let i=0;i<94;i++)box(i,88+i*.34,1,40,'#ffdf99');
  }else if(key==='console'||key==='night'){
    for(let i=0;i<22;i++)box(i*47%249,i*17%54,1.4,1.4,'#ffffff');
    for(let i=0;i<12;i++)box(i*23,89+Math.sin(i)*6,14,2,'#e18feb');
  }else for(let i=0;i<20;i++)box(i*14,50+i*43%58,11,70,'#161822');
}
