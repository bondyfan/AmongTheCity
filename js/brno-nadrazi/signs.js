import * as THREE from 'three';
import { tod } from '../worldclock.js';
import { plate } from '../stationkit.js';
import { portalAngle } from './hall.js';

function face(w,h,pixels,draw){
  const c=document.createElement('canvas');
  c.width=pixels;c.height=Math.round(pixels*h/w);
  draw(c.getContext('2d'),c.width,c.height);
  const map=new THREE.CanvasTexture(c);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  return new THREE.Mesh(new THREE.PlaneGeometry(w,h),
    new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false}));
}

export function lettering(group,y){
  const logo=face(11.9,2.18,1024,(ctx,w,h)=>{
    ctx.textAlign='center';
    ctx.font='bold 87px Arial';
    for(const [text,base] of [['BRNO',.43],['hlavní nádraží',.92]]){
      ctx.fillStyle='#192137';ctx.fillText(text,w/2+3,base*h+4);
      ctx.fillStyle='#385398';ctx.fillText(text,w/2,base*h);
    }
  });
  logo.rotation.y=portalAngle;
  logo.position.set(.27,y+6.84,2.82);
  group.add(logo);

  const tower=new THREE.Group();
  tower.position.set(-13.7,y+18.73,-6.8);
  tower.rotation.y=portalAngle;
  group.add(tower);
  const dial=face(4.35,4.35,256,ctx=>{
    ctx.translate(128,128);
    ctx.beginPath();ctx.arc(0,0,124,0,Math.PI*2);
    ctx.fillStyle='#e3dcc7';ctx.fill();
    ctx.strokeStyle='#8c8473';ctx.lineWidth=7;ctx.stroke();
    ctx.fillStyle='#141413';ctx.font='bold 26px serif';ctx.textAlign='center';
    for(let i=0;i<60;i++){
      ctx.fillRect(-1.6,-114,3.2,i%5?6:14);
      if(i%5===0)ctx.fillText(['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'][i/5],0,-75);
      ctx.rotate(Math.PI/30);
    }
  });
  const hour=new THREE.BoxGeometry(.115,1.26,.04).translate(0,.51,0);
  const minute=new THREE.BoxGeometry(.085,1.92,.05).translate(0,.8,0);
  const metal=new THREE.MeshBasicMaterial({color:0x151515}), hands=[];
  for(let i=0;i<4;i++){
    const side=new THREE.Group();
    tower.add(side);
    side.rotation.y=i*Math.PI/2;
    const h=new THREE.Mesh(hour,metal),m=new THREE.Mesh(minute,metal),d=dial.clone();
    d.position.z=3.19;h.position.z=3.26;m.position.z=3.34;
    side.add(d,h,m);hands.push([h,m]);
  }
  return night=>{
    dial.material.color.setScalar(.92-.53*night);
    const t=tod()*24*Math.PI*2;
    for(const [h,m] of hands){h.rotation.z=-t/12;m.rotation.z=-t;}
  };
}

function departures(ctx,w,h){
  ctx.fillStyle='#101827';ctx.fillRect(0,0,w,h);
  ctx.fillStyle='#22599a';ctx.fillRect(.1*w,.08*h,w*.8,.84*h);
  ctx.fillStyle='#fff';ctx.font='bold '+Math.floor(h*.12)+'px Arial';
  ctx.fillText('SMĚR    /    DIRECTION                   PŘES    /    VIA',w*.15,h*.25);
  // Destination examples only. No fictional departure times or track calls.
  for(const [i,name] of ['Praha hl. n.','Břeclav','Blansko','Česká Třebová'].entries()){
    ctx.fillStyle=i%2?'#ffffff':'#ffdc75';
    ctx.fillText('→    '+name,w*.15,h*(.42+.142*i));
    ctx.fillText(['Pardubice hl. n.','Vranovice','Adamov','Letovice'][i],w*.55,h*(.42+.142*i));
  }
}

export function hallInterior(k) {
  // The main concourse is two storeys high. A glazed lantern and curved
  // plaster coves frame its ceiling, above four pairs of marble columns.
  k.box(0,16.75,-15.4,18.55,.48,30.6,'ceiling');
  k.box(0,16.44,-15.4,8.5,.18,12.9,'led');
  for(let a=-4;a<=4;a++)k.box(a,16.32,-15.4,.046,.09,13,'steel');
  for(let b=-6;b<=6;b++)k.box(0,16.32,b-15.4,8.6,.09,.047,'steel');
  for(const side of [-1,1]){
    for(let j=0;j<5;j++){
      const tilt=(j+.5)*Math.PI/10;
      k.box(side*(5.6+3.65*Math.cos(tilt)),12.7+3.65*Math.sin(tilt),-15.36,
        .22,1.19,29.9,'ceiling',{z:side*tilt});
    }
    for(const z of [-4.6,-7.7,-14.8,-18.4,-25,-28.3]){
      const x=8.77*side;
      k.box(x,2.04,z,1.07,4.1,1.28,'step');
      k.round(x,8.25,z,.66,8.4,'wood');
      for(const y of [4.23,12.4])k.round(x,y,z,.95,.46,'airdark');
      k.box(x,12.86,z,1.18,.38,1.42,'ceiling');
    }
    k.box(side*8.95,13.3,-15.4,.92,.4,29.7,'airwall');
    k.box(side*9.17,8.6,-15.4,.14,9.5,29.7,'airwall');
    for(const z of [-4.9,-11,-17,-23,-28.5])k.box(side*7.7,14.55,z,.47,.21,.47,'lamp');
  }
  for(const u of [-4.26,0,4.26]){
    k.box(u,10.88,-29.81,3.89,7.85,.19,'airgrey');
    k.box(u,10.87,-29.69,3.41,7.23,.09,'airseat');
    for(let i=0;i<4;i++)k.box(u-1.68+1.12*i,10.87,-29.61,.075,7.23,.09,'dark');
    for(let i=0;i<5;i++)k.box(u,7.3+1.79*i,-29.58,3.44,.102,.09,'dark');
    k.box(u,14.67,-29.55,3.96,.29,.45,'ceiling');
  }
  k.box(0,15.38,-29.65,17.92,.34,.51,'airwall');
  k.box(0,5.51,-29.54,17.55,2.93,.35,'dark');
  k.sign(0,5.51,-29.34,17.48,2.87,0,1024,departures);
  k.sign(-.67,3.54,-26.71,7.85,.66,0,720,plate(['↑   Nástupiště 1      5   6   →']));
  k.box(-.67,3.56,-26.97,7.95,.81,.45,'navy');
  for(const x of [-7,6.2]){
    k.box(x,2.12,-26.68,4.2,3.8,.26,'airgrey');
    k.box(x,1.95,-26.45,3.9,1.72,.25,'airdark');
    k.box(x,1.06,-26.24,4.25,.1,.56,'steel');
    k.sign(x,3.47,-26.5,4,.65,0,320,plate(['Jízdenky  /  Tickets']),'tickets');
  }
  // Arcade and the glazed entrance. Leave the central doorway unobstructed.
  for(const [a,b] of [[16.4,29.8],[34.4,52.7]]){
    k.box((a+b)/2,2.46,-7.42,b-a,4.93,.08,'glass');
    for(let x=a;x<=b;x+=1.75)k.box(x,2.48,-7.37,.092,4.96,.14,'dark');
  }
  for(const y of [3.47,4.86])k.box(34.56,y,-7.39,36.4,.095,.16,'dark');
  k.box(34.56,5.21,-7.34,36.5,.78,.28,'airwall');
  k.sign(32,5.19,-7.16,6.36,.68,0,512,plate(['Brno hlavní nádraží']));
  k.box(44.86,4.68,-11.2,71.2,.12,7.55,'airceil');
  for(let x=14;x<80;x+=6){
    k.box(x,4.54,-11.2,2.1,.09,.28,'lamp');
    k.light(x,.02,-11.2,6,6);
    if(x>46&&x<66)continue;
    k.box(x,1.9,-14.95,4.54,3.8,.13,'airdark');
    k.box(x,1.46,-14.86,4.25,2.7,.1,'glass');
    const label=['Kavárna','Občerstvení','Pekařství','Trafika'][(x-14)/6%4];
    k.sign(x,3.42,-14.84,4.26,.56,0,256,plate([label], '#513329'),label);
    for(const u of [-1.46,0,1.46])k.box(x+u,1.49,-14.77,.062,2.82,.12,'steel');
    k.box(x,1.08,-14.79,4.12,.08,.23,'wood');
  }
  k.sign(8.65,4.1,-11,5.8,.64,-Math.PI/2,480,plate(['↑  Nástupiště    •    Východ']));
  k.sign(77.9,4.1,-15,4.9,.61,0,400,plate(['↑  Nástupiště  1   5   6']));
}
