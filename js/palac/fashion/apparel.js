import {merchandise} from './stock.js';
import {milk,coal,steel,metal,timber,fabric,hide,glow,mirror} from './geometry.js';
import {handbag,shoe} from './shoes.js';

const formal=r=>r==='suit'||r==='shirts';
const outdoor=r=>r==='trail'||r==='ski';
const sport=r=>['team','training','running'].includes(r);
const soft=r=>['intimate','active','legs'].includes(r);

// Tailor's dummies in the windows. Joint positions, hemlines, lapels and
// equipment follow the selection. The legs are also used for hosiery.
function mannequin(g,x,z,h,i,pose){
  const {lathe,face,color,p,detail}=g,r=p.range;
  const suit=formal(r),dress=r==='gown'||r==='linen',short=sport(r)||r==='active';
  const c=color(i),m=r==='leather'?hide:fabric,form=0xe2d8c8;
  const coat=r==='leather'||r==='suit'||outdoor(r);
  const legwear=r==='legs',bottom=r==='jeans'?color(i+1):r==='intimate'?form:legwear?c:0x343943;
  const lean=pose*.058,sleeve=short||r==='casual'||r==='print';
  for(const s of [-1,1]){
    const foot=x+s*.134+lean,off=s*pose*.08;
    if(r!=='gown'){
      lathe(foot,z+off,h,[[0,.069,.118,0,-.042],[.091,.064,.078],[.105,0]],legwear?0x25222a:color(i+2),hide,6);
      lathe(x+s*.092,z,h,[[.072,.053,.06,s*.042+lean,off],[.38,.066,.075,s*.024+lean,off*.5],
        [.5,.059,.068,lean],[.84,.091,.095]],short?form:bottom,fabric,6);
      if(short)lathe(x+s*.09,z,h,[[.62,.102,.11,lean],[.95,.099,.115]],bottom,fabric,6);
    }
    if(legwear)continue;
    const arm=x+s*.224;
    lathe(arm,z,h,[[.79,.037,.049,s*.095,-.14],[.96,.044,.046,s*.091,-.09],[1.14,.052,.061,s*.086,-.01],
      [1.38,.064,.065,s*.041],[1.47,.062,.072]],form,0,6);
    if(r!=='gown'&&r!=='intimate'){
      lathe(arm,z,h,[[sleeve?1.23:.91,.056,.066,s*(sleeve?.068:.094),sleeve?0:-.09],
        [1.37,.079,.086,s*.043],[1.471,.068,.09],[1.49,0]],c,m,6);
    }
  }
  if(legwear){
    lathe(x,z,h,[[.78,.178,.119],[.99,.128,.107],[1,0]],c,fabric,8);
    return;
  }
  const skirt=r==='gown'?.072:r==='linen'?.5:coat?.693:.83;
  const bust=suit||sport(r)?.24:.205;
  lathe(x,z,h,[[skirt,dress?.37:.2,dress?.285:.134],[.92,.194,.134],[1.1,coat?.187:.14,.119],
    [1.34,bust,.145],[1.448,bust+.02,.128],[1.52,.093,.084]],c,m,detail?10:8);
  lathe(x,z,h,[[1.485,.065,.063],[1.56,.06,.064],[1.616,.095,.096,0,-.016],
    [1.735,.107,.116],[1.81,.074,.082],[1.846,0]],form,0,detail?10:6);
  const chest=(u,y,b=.148)=>[x+u,z-b,h+y];
  if(suit){
    face(chest(-.108,1.484),chest(.108,1.484),chest(0,1.072),chest(0,1.072),milk);
    for(const s of [-1,1])face(chest(.09*s,1.49,.15),chest(.18*s,1.4,.15),chest(0,1.062,.15),chest(.02*s,1.23,.15),0x555568);
    face(chest(-.022,1.45,.154),chest(.022,1.45,.154),chest(.035,1.235,.154),chest(0,1.19,.154),p.accent);
  }else if(dress||r==='intimate'){
    lathe(x,z,h,[[1.065,.16,.137],[1.114,.153,.136]],p.accent,metal,8);
    face(chest(-.077,1.498),chest(.077,1.498),chest(0,1.343),chest(0,1.343),form);
  }else if(outdoor(r)||r==='leather'){
    lathe(x,z,h,[[1.4,.16,.105,0,.072],[1.573,.143,.12,0,.073],[1.58,.099,.074,0,.073]],c,m,7);
    g.box(x,z-.145,h+.76,.019,.017,.743,p.ink,metal);
    g.box(x+.12,z-.13,h+1.31,.071,.02,.043,p.accent,glow);
  }else{
    face(chest(-.16,1.23),chest(.161,1.295),chest(.154,1.37),chest(-.16,1.306),p.accent);
    if(r==='street'||r==='urban'||r==='board'){
      lathe(x,z,h,[[1.73,.124,.126],[1.82,.118,.105],[1.874,0]],color(i+2),fabric,8);
      g.box(x,z-.129,h+1.738,.17,.14,.014,color(i+2));
    }
  }
}


function pack(g,x,z,h,i){
  const {lathe,box,color}=g;
  lathe(x,z,h,[[0,.16,.09],[.11,.197,.125],[.403,.177,.122],[.5,.105,.082],[.513,0]],color(i),fabric,8);
  box(x,z-.108,h+.08,.26,.08,.16,color(i+1),fabric);
  box(x,z-.152,h+.201,.228,.01,.018,steel,metal);
  box(x,z-.122,h+.354,.075,.018,.046,milk);
}

function winterGear(g,x,z,h){
  const {p,face,box}=g;
  for(const s of [-1,1]){
    const at=(t,a)=>[x+s*(.12+t*.13)+a,z,h+t];
    face(at(0,-.055),at(0,.055),at(1.8,.074),at(1.8,-.074),p.accent,hide);
    face(at(1.8,-.074),at(1.8,.074),at(1.89,.035),at(1.89,-.035),p.ink);
    for(const y of [.68,1.0])box(x+s*(.12+y*.13),z-.05,h+y,.099,.13,.119,coal);
  }
}

export function fashionWindow(g,x,width,s){
  const {box,p,w,lathe,detail}=g,r=p.range;
  const span=Math.min(width-.18,w>14?3.9:2.8);
  const y=p.layout==='street'?.16:.24;
  box(x,1,.03,span,1.21,y-.03,p.fixture,timber);
  box(x,1,y,span,1.21,.034,p.ink,glow);
  g.solid(x,1,.03,span,1.17,1.66);
  const h=y+.034;
  if(span<.72){
    // Shirt shop with narrow panes on either side of the 2.3 m entrance.
    for(let j=0;j<3;j++){
      box(x,1,h+j*.56,span,.62,.044,p.fixture,timber);
      folded(g,x,1,h+.044,j);
    }
    return;
  }
  const count=span>2.65?3:span>1.6?2:1;
  for(let j=0;j<count;j++){
    const a=x+span*((j+.5)/count-.5),z=j%2?1.21:.94;
    const i=j+(s===1?2:0);
    if(j===0&&s===1&&(r==='ski'||r==='board'||r==='trail'&&p.id===207)){
      if(r==='board'){
        lathe(a,z,h,[[0,.06,.04],[.08,.172,.042],[1.38,.17,.041],[1.48,0]],p.accent,fabric,8);
        for(const y of [.43,.98])box(a,z-.061,h+y,.22,.144,.134,coal);
      }else winterGear(g,a,z,h);
    }else if(j===0&&(count>1||s===1)&&(r==='leather'||outdoor(r)||sport(r))){
      box(a,z,h,.63,.61,.66,p.panel);
      if(r==='leather')handbag(g,a,z,h+.66,g.color(i),1.38);
      else if(outdoor(r))pack(g,a,z,h+.66,i+1);
      else if(r==='team'){
        const rings=[];
        for(let t=0;t<=8;t++)rings.push([.16-.16*Math.cos(t*Math.PI/8),.16*Math.sin(t*Math.PI/8)]);
        lathe(a,z,h+.66,rings,0xda8036,hide,10);
        lathe(a,z,h+.66,[[.151,.163],[.169,.163]],coal,hide,10);
      }else shoe(g,a,z,h+.66,'runner',g.color(i),-s,1.4);
    }else merchandise(g,a,z,true,mannequin,h,i,(j%2?-1:1)*s);
  }
  if(detail&&r==='legs')for(let i=0;i<count;i++)box(x,1.39,1.47+i*.19,span*.78,.081,.11,g.color(i+1));
}

function folded(g,x,z,h,i){
  for(let j=0;j<4;j++){
    g.box(x,z,h+j*.049,.39,.34,.046,g.color(i+(j>>1)),fabric);
    if(g.detail)g.box(x,z-.172,h+.008+j*.049,.064,.01,.024,milk);
  }
  if(formal(g.p.range))g.box(x,z+.057,h+.195,.125,.099,.047,milk);
}

export function garmentRack(g,x,z,l,i,table){
  const {box,p}=g;
  if(table){
    box(x,z,.03,.8,l,.68,p.fixture,timber,true);
    box(x,z,.71,.89,l+.03,.08,milk);
    for(let a=0;a<Math.floor(l/.48);a++)merchandise(g,x,z-l/2+.25+a*.48,false,folded,.79,a+i);
    return;
  }
  const top=p.range==='gown'?2.05:1.78;
  g.solid(x,z,.03,.71,l,top);
  box(x,z,.04,.72,l,.09,p.fixture,timber);
  for(const s of [-1,1])box(x,z+s*(l/2-.05),.13,.041,.041,top-.12,steel,metal);
  box(x,z,top,.056,l,.048,steel,metal);
  // Coloured cores give a full rail even outside the near-view radius.
  // A six-sided cross section includes the shoulders and the visible hem.
  for(let j=0;j<4;j++){
    const t=z+l*((j+.5)/4-.5),c=g.color(i+(j>>1));
    const hem=p.range==='gown'?.23:soft(p.range)?.88:.54+(j%2)*.09;
    const section=z=>[[x-.219,z,hem],[x+.219,z,hem],[x+.282,z,top-.36],
      [x+.07,z,top-.18],[x-.07,z,top-.18],[x-.282,z,top-.36]];
    const a=section(t-l*.124),b=section(t+l*.124);
    g.join(a,b,c,fabric);
    for(const edge of [a,b]){
      g.face(edge[0],edge[1],edge[2],edge[5],c,fabric,.91);
      g.face(edge[5],edge[2],edge[3],edge[4],c,fabric);
    }
  }
}

export function stockGarments(g,x,z,l,i){
  const {p,detail,face,box,color}=g,r=p.range;
  const n=Math.floor(l/(detail?.167:.28)),top=r==='gown'?2.05:1.78;
  for(let j=0;j<n;j++){
    const t=z+l*((j+.5)/n-.5),c=color(i+Math.floor(j*2/n));
    const hem=r==='gown'?.199:soft(r)?.83:.49+((j+i)%3)*.039;
    box(x,t,top-.218,.019,.019,.22,steel,metal);
    for(const s of [-1,1]){
      const at=(dx,z,h)=>[x+s*dx,t+z,h];
      face(at(0,0,top-.07),at(.29,0,top-.25),at(.27,0,top-.27),at(0,0,top-.095),p.fixture,timber);
      const edge=r==='gown'?.34:r==='jeans'?.23:.256;
      face(at(.26,-.059,top-.25),at(.26,.061,top-.25),at(edge,.065,hem),at(edge,-.065,hem),c,fabric);
      face(at(0,-.059,top-.14),at(.26,-.059,top-.25),at(edge,-.065,hem),at(0,-.065,hem),c,fabric,.89);
      if(!soft(r)&&r!=='jeans')face(at(.26,0,top-.25),at(.345,0,top-.35),at(.303,0,hem+.1),at(.209,0,hem+.15),c,fabric);
    }
    if(j%3===1)box(x-.285,t,top-.61,.02,.068,.091,milk);
  }
}

export function fittingRooms(g){
  const {w,d,p,box}=g;
  const x=-w/2+1.02,z=d-1.139;
  box(x,z,.04,1.58,1.74,2.57,p.fixture,timber,true);
  for(let j=0;j<10;j++)box(x-.675+j*.149,z-.887,.13,.139,.06+(j%2)*.051,2.23,j%2?p.accent:p.panel,fabric);
  box(x,z-.92,2.37,1.6,.143,.055,steel,metal);
  box(x+1.39,d-.259,.25,.9,.05,2.1,0xd0dbde,mirror);
}
