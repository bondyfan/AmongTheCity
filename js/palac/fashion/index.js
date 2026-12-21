import {lighting} from './decor.js';
import {profiles} from './profiles.js';
import {room,metal,timber,glow,milk,steel} from './geometry.js';
import {frontage,interior,checkout} from './shell.js';
import {shoeWindow,shoeRack,stockShoes,fitting,bags} from './shoes.js';
import {fashionWindow,garmentRack,stockGarments,fittingRooms} from './apparel.js';
import {beautyWindow,beautyRack,stockBeauty} from './cosmetics.js';
import {jewelWindow,counter,kiosk} from './jewellery.js';
import {merchandise} from './stock.js';
import {studio} from '../retail/fixtures.js';

function racks(g,shoes,beauty){
  const {w,d,p}=g;
  const wide=p.layout==='warehouse'||p.layout==='gallery';
  const space=wide?2.66:2.93;
  const columns=w<5.55?0:Math.max(1,Math.floor((w/2-.41)/space));
  const end=d-3.44;
  const start=p.layout==='studio'?3.2:2.67;
  const rows=Math.max(0,Math.floor((end-start+1.46)/(wide?5.03:4.41)));
  if(!rows||!columns)return;
  const span=(end-start)/rows;
  let i=0;
  for(let j=0;j<rows;j++)for(let col=0;col<columns;col++)for(const s of [-1,1]){
    const x=s*(Math.min(1.69,w/2-1.15)+col*space);
    const length=Math.min(span-.63,wide?3.48:p.layout==='islands'?2.04:2.74);
    const z=start+span*j+length/2+(s>0&&p.layout==='islands'?.44:0);
    g.part('rack'+i,()=>{
      // A recessed shadow at the foot of each gondola seats it on the floor.
      const footprint=(a,b)=>[x+a*.493,z+b*length*.512,.032];
      g.face(footprint(-1,-1),footprint(1,-1),footprint(1,1),footprint(-1,1),p.floor,0,.59);
      if(shoes&&col===0&&((j===0&&s<0)||(j===1&&s>0&&p.id===84))){
        fitting(g,x,z+.18);
      }else if(p.id===84&&col===1&&s===1&&j===0){
        bags(g,x,z,length,i);
      }else if(shoes){
        shoeRack(g,x,z,length,i);
        merchandise(g,x,z,false,stockShoes,length,i);
      }else if(beauty){
        beautyRack(g,x,z,length,i);
        merchandise(g,x,z,false,stockBeauty,length,i);
      }else{
        const table=p.range!=='gown'&&(i%4===1||p.layout==='islands'&&i%2===0);
        garmentRack(g,x,z,length,i,table);
        if(!table)merchandise(g,x,z,false,stockGarments,length,i);
      }
    },'shelf');
    i++;
  }
}

function signature(g){
  const {p,box,w,d,sign}=g;
  const width=Math.min(w*.66,6.5);
  const z=Math.min(d*.51,5.85);
  const height=p.layout==='gallery'?3.42:3.11;
  box(0,z,height,width,.12,.454,p.panel);
  sign(0,z-.069,height+.225,width-.09,.36,'department');
  for(const s of [-1,1])box(s*width*.38,z,height+.454,.022,.024,4.32-height-.454,steel,metal);
  if(p.id===84){
    // A recessed red runner, framed oak ceiling and two lit shoe islands.
    for(const s of [-1,1]){
      box(s*.958,d/2,.03,.044,d-.4,.005,p.accent);
      box(s*3.1,d*.44,3.94,.168,d*.83,.243,p.fixture,timber);
      for(let j=0;j<4;j++)box(s*3.1,2+j*4,3.91,.095,2.17,.037,milk,glow);
    }
  }
}

export function fashionShop(k,t,detail){
  const profile=profiles.get(t.id);
  if(!profile)return false;
  const g=room(k,t,profile,detail);
  if(profile.portal==='kiosk'){
    g.part('island',()=>kiosk(g),'shelf');
    return true;
  }
  const shoes=profile.range==='shoe',beauty=t.kind==='beauty',jewel=t.kind==='jewel';
  interior(g);
  lighting(g);
  frontage(g,jewel?jewelWindow:shoes?shoeWindow:beauty?beautyWindow:fashionWindow);
  // dm belongs to both catalogues. Use its cosmetics displays with the
  // drugstore's department signs and one shared shell and doorway.
  if(t.id===90){
    const {label,brand}=studio(k,t,detail);
    label(brand,0,g.d-1,2.1,3.9,.72,0);
    ['VLASY','ÚKLID','DĚTI','HYGIENA'].forEach((key,i)=>
      label(key,(i-1.5)*2.45,3.1,2.86,2.16,.47));
  }
  if(jewel){
    counter(g,0,Math.min(5,g.d*.64),Math.min(5.2,g.w*.72));
  }else{
    checkout(g);
    racks(g,shoes,beauty);
    if(!shoes&&!beauty&&g.w>5.5&&g.d>7.3)fittingRooms(g);
    if(g.d>=8.2)signature(g);
  }
  return true;
}
