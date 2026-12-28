import * as T from 'three';
import { shopBatch } from '../alza/batch.js';
import { shopMark } from '../shop-sign.js';
import { paintShop } from '../shop-art.js';

const burgundy=0x791e2a, brass=0xd2a558, cold=0xdce9eb, enamel=0xfff0d7, graphite=0x282529;
const meat=[0xb83e40,0xbc634c,0x942e34,0xdd8a7b,0x7d342c,0x9e503d];
const labels={
  cz:['ŘEZNICTVÍ','MASO','UZENINY','VÝCHOD'],
  'be-liege':['BOUCHERIE','VIANDES','CHARCUTERIE','SORTIE'],
  en:['BUTCHER','MEAT','SAUSAGES','EXIT'],
};

function sheet(unit) {
  const [type,fresh,cured,exit]=labels[unit.region]||labels.en;
  const canvas=document.createElement('canvas'),tiles={};
  canvas.width=1024;
  canvas.height=512;
  const g=canvas.getContext('2d');
  const mark=shopMark({sign:burgundy,trim:enamel,shop:{symbol:'knife',style:'rail',logo:'',
    title:unit.name.toUpperCase(),lit:true}});
  paintShop(g,mark.label,0,0,1024,180);
  tiles.name=[.002,334/512,.998,510/512];
  for(const [i,s] of [type,fresh,cured,exit].entries()) {
    const x=i%2*512,y=184+Math.floor(i/2)*126;
    g.fillStyle=i===3?'#28533e':'#252323';
    g.fillRect(x,y,512,126);
    g.strokeStyle='#c9a163';
    g.lineWidth=3;
    g.strokeRect(x+8,y+8,496,110);
    g.fillStyle='#ffefd7';
    g.textAlign='center';
    g.textBaseline='middle';
    g.font='bold 62px Georgia,serif';
    g.fillText(s,x+256,y+66,450);
    tiles[i]=[(x+3)/1024,1-(y+123)/512,(x+509)/1024,1-(y+3)/512];
  }
  g.fillStyle='#142e30';
  g.fillRect(0,440,1024,72);
  for(let i=0;i<17;i++) {
    g.fillStyle='rgba(190,228,249,.12)';
    g.beginPath();
    g.moveTo(i*61,440);g.lineTo(i*61+15,440);g.lineTo(i*61-8,512);g.lineTo(i*61-23,512);g.fill();
  }
  tiles.glass=[.002,.005,.998,68/512];
  return {canvas,tiles};
}

function hooks({rod,box},x,y,z,span,count) {
  rod([x-span/2,y,z],[x+span/2,y,z],.029,brass);
  for(let i=0;i<count;i++) {
    const a=x+span*((i+.5)/count-.5),h=.27+.17*Math.abs(Math.sin(i*12.23));
    const col=meat[(i+2)%6],w=.068+(i%3)*.016;
    rod([a,y,z],[a,y-.092,z],.012,cold);
    rod([a,y-.092,z],[a+.018,y-h,z],w,col);
    for(const k of [.52,.83])box(a+.018*k,y-h*k,z,w*1.04,.014,w*.96,k===.52?enamel:brass);
    rod([a+.018,y-h,z],[a+.023,y-h-.028,z],w*.45,col);
  }
}

// Trays of marbled cuts and tied sausage links under the refrigerated rail.
function trays({rod,box},x,y,z,w,n,deep) {
  const pitch=w/n;
  for(let i=0;i<n;i++) {
    const u=x+(i+.5-n/2)*pitch;
    box(u,y,z,pitch-.027,.034,deep ? .53 : .16,cold);
    for(let j=0;j<(deep?4:1);j++) {
      const v=z+(j-1.5)*(deep ? .114 : 0),c=meat[(i+j%2)%6];
      if(i>=n*.5) {
        for(let l=0;l<2;l++) {
          const a=v+l*.042;
          rod([u-pitch*.39,y+.055,a],[u+pitch*.39,y+.061,a],.051,c);
          box(u,y+.061,a,.015,.055,.05,enamel);
        }
      } else {
        const a=u-pitch*.34,b=u+pitch*.34;
        rod([a,y+.083,v],[b,y+.071,v],.113,0xf3b599);
        rod([a,y+.091,v],[b+.008,y+.08,v],.109,c);
        for(let k=-1;k<=1;k++)box(u+k*.077,y+.14-k*.003,v,.014,.011,.078,enamel,.34+k*.11);
      }
    }
    const tag=z+(deep ? .29 : .09);
    box(u,y+.077,tag,Math.min(.17,pitch*.6),.084,.018,graphite);
    box(u,y+.08,tag+.011,.092,.012,.004,enamel);
  }
}

function glass(group,x,y,z,w,h,tilt=0) {
  const pane=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({
    transparent:true,opacity:.18,depthWrite:false,color:0x9dc6d2,side:T.DoubleSide}));
  pane.position.set(x,y,z);
  pane.rotation.x=tilt;
  group.add(pane);
}

function dispose(group) {
  group.removeFromParent();
  for(const mesh of group.children) {
    mesh.geometry.dispose();
    mesh.material.map?.dispose();
    mesh.material.dispose();
  }
  group.clear();
}

export function windowDisplay(unit) {
  const group=new T.Group(),w=unit.e.w;
  group.name='Butcher / '+unit.name;
  const k=shopBatch(group,sheet(unit),group.name),{box,print}=k;
  const door=.97,x=-door/2,span=w-door-.14,d=(w-door)/2;
  // Recessed plinth under the threshold on sloping pavements.
  box(0,-.28,.116,w,.56,.211,graphite);
  box(0,1.31,.074,w,2.77,.16,graphite);
  box(0,2.438,.195,w+.055,.52,.155,burgundy);
  print('name',0,2.439,.277,w,.5);
  for(const y of [2.171,2.716])box(0,y,.19,w+.1,.036,.235,brass);
  for(const u of [-w/2,w/2,w/2-door])box(u,1.065,.194,.071,2.14,.124,burgundy);
  box(d,1.03,.187,door-.09,2.065,.044,brass);
  print('glass',d,1.04,.212,door-.125,1.992);
  box(d,1.27,.23,door-.122,.102,.018,burgundy);
  box(d-.31,1.04,.26,.045,.56,.06,brass);
  box(x,.34,.197,span+.066,.77,.154,burgundy);
  for(const y of [.09,.675,1.04])box(x,y,.213,span+.066,.034,.16,brass);
  if(w<2)print(0,d,1.66,.238,.82,.22);
  else print(0,x,.388,.279,Math.min(span-.04,1.71),.414);
  hooks(k,x,2.02,.216,span-.056,Math.max(3,Math.floor(span/.16)));
  trays(k,x,.75,.19,span,Math.max(3,Math.floor(span/.32)),false);
  trays(k,x,1.084,.19,span,Math.max(3,Math.floor(span/.44)),false);
  if(span>1.3)for(const sign of [-1,1]) {
    const a=sign*span*.25;
    print(sign<0?1:2,x+a,1.385,.24,span*.42,.198);
    box(x+a,1.385,.214,span*.42+.023,.219,.044,brass);
  }
  box(x,2.11,.234,span,.024,.064,0xffe6ca,0,2);
  glass(group,x,1.43,.30,span,1.41);
  k.finish();
  return {group,dispose:()=>dispose(group)};
}

export function counterRoom(unit) {
  const group=new T.Group(),layout=counterPlan();
  group.name='Butcher / '+unit.name;
  const k=shopBatch(group,sheet(unit),group.name),{box,print,rod}=k;
  const {width:w,depth:d,height:h,deskZ:z,edge,door}=layout;
  for(const item of layout.items)if(item.wall) {
    box(item.x,h/2,item.z,item.w,h,item.d,0xe2ddd1);
    box(item.x,.44,item.z,item.w+.025,.88,item.d+.025,burgundy);
    box(item.x,.91,item.z,item.w+.033,.04,item.d+.033,brass);
  }
  box(0,-.045,-d/2,w,.09,d,0x847971);
  for(let i=-5;i<5;i++)for(let j=0;j<10;j++)
    box((i+.5)*.54,.001,-(j+.5)*.54,.529,.01,.529,(i+j)%2?0xd4cdc1:0xbdb6ad);
  box(0,h,-d/2,w,.1,d,0xf2eee6);
  box(0,h/2,-.08,door,h,.1,graphite);
  print('glass',0,1.1,-.14,door-.08,2.12,Math.PI);
  print(3,0,2.39,-.14,1.06,.27,Math.PI);
  for(const a of [-1,1]) {
    const x=a*1.2;
    box(x,h-.087,-2.62,.39,.076,3.54,0xfff4df,0,2.4);
    print(a<0?1:2,x,2.18,-d+.12,1.82,.45);
    hooks(k,x,1.84,-d+.34,1.91,12);
    box(x,1.06,-d+.32,2.36,.1,.45,0x896045);
    print(a<0?2:1,a*(edge-.082),1.79,-2,1.54,.4,-a*Math.PI/2);
    for(let i=0;i<3;i++) {
      const u=x+i*.46-.44;
      rod([u,h,-2.99],[u,2.42,-2.99],.018,graphite);
      rod([u,2.45,-2.99],[u,2.27,-2.99],.228,burgundy);
      rod([u,2.27,-2.99],[u,2.245,-2.99],.201,enamel);
    }
  }
  print('name',0,2.73,-d+.109,3.57,.533);
  box(0,.35,z,w-.19,.7,.89,burgundy);
  for(const y of [.095,.59,.665])box(0,y,z+.45,w-.2,.032,.043,brass);
  for(let i=-25;i<=25;i++)box(i*.098,.34,z+.45,.025,.423,.015,0x60262c);
  box(0,.715,z,w-.2,.065,.97,cold);
  trays(k,0,.785,z,4.87,12,true);
  box(0,1.18,z-.24,w-.2,.07,.45,0xaba7a0);
  for(const x of [-2.5,-1.25,0,1.25,2.5]) {
    rod([x,.72,z+.46],[x,1.205,z-.01],.035,cold);
    box(x,.958,z-.09,.02,.494,.28,cold);
  }
  box(0,1.165,z-.018,5.08,.04,.055,0xffe4c6,0,2.1);
  glass(group,0,.957,z+.228,w-.33,.672,-.77);
  // Counter scale, weighing pan and a raised customer-facing readout.
  box(1.45,1.295,z-.24,.51,.159,.39,graphite);
  box(1.45,1.385,z-.24,.486,.03,.35,cold);
  box(1.71,1.49,z-.29,.042,.46,.042,cold);
  box(1.71,1.71,z-.29,.365,.162,.077,graphite);
  box(1.71,1.71,z-.248,.275,.071,.016,0x80e8c1);
  k.finish();
  return {group,layout,update(){},dispose:()=>dispose(group)};
}

export function counterPlan() {
  const width=5.4,edge=width/2,depth=5.4,height=3.12,deskZ=-3.48,door=1.28;
  const items=[{x:0,z:deskZ,w:width,d:1}];
  for(const sign of [-1,1]) {
    items.push({wall:true,x:sign*(edge-.04),z:-depth/2,w:.08,d:depth});
    items.push({wall:true,x:sign*(width+door)/4,z:-.06,w:edge-door/2,d:.12});
  }
  items.push({wall:true,x:0,z:-depth+.04,w:width,d:.08});
  return {width,edge,depth,height,deskZ,door,items,clerkX:0,split:-depth};
}
