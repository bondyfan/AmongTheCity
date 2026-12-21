import {merchandise} from './stock.js';
import {milk,coal,gold,steel,glow,fabric,timber,metal,hide} from './geometry.js';

// Face-on elliptical ribbon. Also used for settings, chains and bezels.
function loop(g,x,z,h,w,r,t,c,n=12){
  const at=(i,b)=>[x+(w-b)*Math.cos(i*2*Math.PI/n),z,h+(r-b)*Math.sin(i*2*Math.PI/n)];
  for(let i=0;i<n;i++)g.face(at(i,0),at(i+1,0),at(i+1,t),at(i,t),c,metal);
}
function watch(g,x,z,h,i,s){
  const {box,face,color}=g;
  box(x,z,h,.073*s,.06*s,.325*s,color(i),hide);
  box(x,z-.04*s,h+.096*s,.132*s,.03*s,.133*s,coal);
  const front=z-.057*s,y=h+.16*s;
  loop(g,x,front,y,.082*s,.082*s,.015*s,i%2?steel:gold);
  for(const [u,v] of [[-.04,.038],[.029,.024]]){
    face([x,front-.002,y],[x+.009*s,front-.002,y],[x+(u+.005)*s,front-.002,y+v*s],
      [x+u*s,front-.002,y+v*s],milk,glow);
  }
}
function bust(g,x,z,h,i,s){
  const {p,lathe}=g,c=i%2?0x28262d:0xece2d3;
  lathe(x,z,h,[[0,.088*s,.074*s],[.08*s,.102*s,.081*s],[.293*s,.179*s,.092*s],
    [.328*s,.077*s,.073*s],[.394*s,.071*s,.062*s],[.395*s,0]],c,fabric,8);
  loop(g,x,z-.092*s,h+.274*s,.103*s,.137*s,.009*s,p.range==='diamond'?steel:gold);
  const at=(dx,y)=>[x+dx*s,z-.096*s,h+y*s];
  g.face(at(-.037,.132),at(0,.171),at(.037,.132),at(0,.074),g.color(i+1),metal);
  g.face(at(-.037,.132),at(0,.171),at(.004,.132),at(0,.074),milk,glow);
}
function ornament(g,x,z,h,i,s){
  const {p,box}=g;
  if(p.range==='watch'||p.id===135&&i%2)watch(g,x,z,h,i,s);
  else if(p.range==='charms'||p.range==='bijou'&&i%2){
    box(x,z,h,.227*s,.116*s,.253*s,i%2?milk:coal,fabric);
    loop(g,x,z-.061*s,h+.132*s,.094*s,.096*s,.009*s,gold);
    for(let j=0;j<5;j++){
      const a=Math.PI*(j+1)/6;
      g.rod(x+.094*s*Math.cos(a),z-.065*s,h+s*(.119-.096*Math.sin(a)),.018*s,.033*s,g.color(j),metal,6);
    }
  }else bust(g,x,z,h,i,s);
}
function casework(g,x,z,w,d,y){
  const {p,box,glass}=g;
  box(x,z,.031,w-.04,d-.04,y-.031,p.fixture,timber,true);
  box(x,z,y,w,d,.06,p.panel,fabric);
  const l=x-w/2,r=x+w/2,f=z-d/2,b=z+d/2,H=y+.576;
  g.part(g.p.portal==='kiosk'?'case':'case'+x,()=>{
    g.solid(x,f+.016,y,w,.032,.586);
    g.solid(x,b-.016,y,w,.032,.586);
    for(const side of [l,r])g.solid(side,z,y,.032,d,.586);
    glass([l,f,H],[r,f,H],[r,b,H],[l,b,H]);
    for(const s of [-1,1]){
      const Z=z+s*d/2,X=x+s*w/2;
      glass([l,Z,y],[r,Z,y],[r,Z,H],[l,Z,H]);
      glass([X,f,y],[X,b,y],[X,b,H],[X,f,H]);
    }
  },'glass');
  for(const s of [-1,1]){
    const Z=z+s*d/2,X=x+s*w/2;
    box(x,Z,H,w,.023,.02,p.accent,metal);
    box(X,z,H,.023,d,.02,p.accent,metal);
    box(x,Z,H-.014,w,.013,.014,milk,glow);
    for(const a of [l,r])box(a,Z,y,.018,.018,.58,p.accent,metal);
  }
}

export function jewelWindow(g,x,width,s){
  const {p,box,sign}=g,w=Math.min(width-.15,2.91);
  casework(g,x,.97,w,.93,.81);
  const n=Math.max(1,Math.floor(w/.405));
  for(let j=0;j<n;j++)merchandise(g,x+w*((j+.5)/n-.5),.89,true,ornament,.87,j+(s===1?1:0),1.15);
  box(x,1.48,.38,w,.104,2.14,p.panel);
  box(x,1.42,1.53,w*.79,.025,.026,milk,glow);
  sign(x,1.413,1.91,w*.92,.28,'department');
}

export function counter(g,x,z,w){
  if(g.p.range==='charms'){
    // A rose-coloured pedestal and circular bracelet carousel.
    g.solid(x,z,.03,1.55,1.55,1.34);
    g.rod(x,z,.03,.694,.83,g.p.fixture,timber,16);
    g.rod(x,z,.86,.8,.069,gold,metal,16);
    g.rod(x,z,.929,.763,.036,milk,glow,16);
    for(let i=-2;i<=2;i++)ornament(g,x+i*.264,z-.43+.063*i*i,.965,i+2,1.06);
    g.rod(x,z+.112,.965,.36,.29,g.p.fixture,timber,12);
    bust(g,x,z+.112,1.255,1,1.23);
    return;
  }
  casework(g,x,z,w,.89,.77);
  const n=Math.min(9,Math.floor(w/.4));
  for(let i=0;i<n;i++)merchandise(g,x+w*((i+.5)/n-.5),z,true,ornament,.83,i,1);
}

export function kiosk(g){
  const {p,box,sign,w,d}=g;
  const watch=p.range==='watch';
  casework(g,0,d/2,w-.09,d-.09,.73);
  for(let i=-2;i<=2;i++){
    ornament(g,i*w*.176,.39,.79,i+2,1.16);
    ornament(g,i*w*.176,d-.38,.79,i+3,1.12);
  }
  for(const s of [-1,1]){
    for(let j=0;j<3;j++)ornament(g,s*(w/2-.26),.88+j*.46,.79,j+1,1);
    box(s*w*.292,d*.54,.79,.049,.05,1.46,p.accent,metal);
  }
  box(0,d*.54,2.16,w*.86,.123,.472,p.panel);
  box(0,d*.54,2.145,w*.86,.136,.018,milk,glow);
  sign(0,d*.54-.07,2.4,w*.84,.419);
  sign(0,.017,.39,w*.9,.38);
  if(watch){
    const z=d*.54-.1;
    loop(g,0,z,1.768,.331,.331,.047,gold,24);
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6;
      box(.265*Math.sin(a),z,1.75+.265*Math.cos(a),.026,.021,.04,milk,glow);
    }
    box(.089,z,1.756,.207,.031,.028,milk);
    box(0,z,1.845,.032,.031,.21,milk);
  }else for(let i=-2;i<=2;i++){
    const x=i*.3;
    loop(g,x,d*.54,1.84,.112,.226,.013,g.color(i+2));
    g.rod(x,d*.54,1.52,.053,.107,g.color(i+1),metal,7);
  }
}
