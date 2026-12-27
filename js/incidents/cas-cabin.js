import { Parts, sides, tau } from '../airframes/parts.js';
import { bodyDims } from '../bodyshape.js';
import { buildHead } from '../bodyhead.js';
import { BodyMesh } from '../bodymesh.js';
import { pickOutfit, seededRnd } from '../wardrobe.js';
import { black, red, white, lime, dark, rubber, steel, mount, label } from './cas-parts.js';

function doorLeaf(root,s,z,length,front) {
  const d=new Parts(),glass=new Parts(),middle=length/2;
  const sill=front?1.855:1.805;
  d.box(red,0,(1.191+sill)/2,middle,.075,sill-1.191,length);
  d.box(white,s*.041,1.413,middle,.013,.222,length);
  d.box(lime,s*.042,1.547,middle,.014,.047,length);
  d.box(black,-s*.039,1.604,middle,.028,.39,length-.064);
  d.box(dark,-s*.076,1.616,middle,.082,.065,length-.21);
  const post=front?.073:.141;
  const l=post,r=length-post,h=2.623;
  for (const a of [post/2,length-post/2])d.box(red,0,(sill+h)/2,a,.075,h-sill,post);
  d.box(red,0,2.658,middle,.075,.074,length);
  d.box(black,s*.035,sill,middle,.038,.05,r-l+.05);
  d.box(black,s*.035,h,middle,.035,.074,r-l+.05);
  for(const a of [l,r])d.box(black,s*.035,(h+sill)/2,a,.033,h-sill,.049);
  glass.patch(white,1,1,(u,v)=>[s*.031,sill+(h-sill)*v,l+(r-l)*u],s>0);
  d.box(black,s*.042,1.664,length-.165,.047,.145,.204);
  d.box(steel,s*.071,1.69,length-.165,.026,.031,.159);
  d.box(rubber,s*.041,2.667,.236,.029,.035,.162);
  const door=mount(root,d,'CAS door');
  mount(door,glass,'CAS side window','glass');
  door.position.set(s*1.186,0,z);
  if(front) {
    // Small enamel shield with the Czech tricolour on the lower door skin.
    label(door,s*.053,1.261,.39,s*Math.PI/2,.132,.137,(text,c,W,H)=>{
      c.scale(W,H);
      c.moveTo(.072,.048); c.lineTo(.928,.048); c.lineTo(.91,.662);
      c.quadraticCurveTo(.867,.852,.5,.968);
      c.quadraticCurveTo(.133,.852,.09,.662); c.closePath();
      c.fillStyle='#153969'; c.fill();
      c.lineWidth=.038; c.strokeStyle='#ffdc78'; c.stroke();
      c.fillStyle='#f8fbff'; c.fillRect(.207,.462,.59,.131);
      c.fillStyle='#d42019'; c.fillRect(.207,.593,.59,.132);
      c.beginPath(); c.moveTo(.207,.462); c.lineTo(.48,.592); c.lineTo(.207,.725);
      c.fillStyle='#154480'; c.fill();
      c.resetTransform();
      text('HZS','#fff',.265,.279,.5,.773);
    },128);
    label(door,s*.053,1.413,middle,s*Math.PI/2,.84,.191,t=>{
      t('HASIČSKÝ ZÁCHRANNÝ SBOR','#192737',.412,.296);
      t('PARDUBICKÉHO KRAJE','#192737',.39,.735);
    });
  } else {
    label(door,s*.053,1.413,middle,s*Math.PI/2,.876,.195,t=>t('HZS ČR','#162637',.84));
  }
  return {s,door};
}

// Bake the same head shapes and wardrobe seeds as the two ground operators
// into the seated mesh. No third actor or skeleton is registered with the scene.
function occupant(p,s) {
  const x=s*.651,y=2.224,z=-2.942,driver=s<0;
  const navy=0x202c3b, hi=0xeaff45, helmet=driver?0xf9f8df:hi;
  const m=new BodyMesh(),dims=bodyDims('m30',1.78);
  const outfit=pickOutfit('m30',seededRnd(driver?714:713),{hairStyle:'crop',hat:null,glasses:false});
  buildHead(m,dims,outfit,{});
  const base=p.pos.length/3;
  for(let i=0;i<m.p.length;i+=3)p.pos.push(x+m.p[i],y+m.p[i+1]-1.67,z+m.p[i+2]);
  p.rgb.push(...m.c);
  for (const i of m.near)p.idx.push(base+i);
  p.oval(helmet,x,y+.086,z,.127,.106,.144,16);
  p.oval(helmet,x,y+.047,z-.058,.138,.016,.138,16);
  p.oval(black,x,y+.07,z-.038,.128,.018,.118,16);
  for(const a of sides){
    p.oval(helmet,x+a*.097,y+.014,z+.036,.032,.063,.071,10);
    p.line(black,.009,[[x+a*.095,y+.022,z],[x+a*.058,y-.085,z-.032],[x,y-.134,z-.045]]);
  }
  p.box(steel,x,y+.095,z-.146,.069,.041,.013);
  p.oval(navy,x,1.849,z+.031,.221,.275,.154);
  p.oval(navy,x,2.041,z,.146,.069,.134);
  p.oval(hi,x,1.902,z+.03,.225,.038,.161);
  p.oval(white,x,1.902,z+.026,.226,.014,.163);
  p.rod(black,.027,[x+.157*s,2.025,z-.08],[x-.147*s,1.692,z-.121]);
  for(const a of sides) {
    const shoulder=[x+a*.178,1.989,z+.012],elbow=[x+a*.246,1.789,z-.149];
    const hand=[x+a*.18,driver?1.944:1.698,z-(driver?.435:.363)];
    p.oval(navy,...shoulder,.086,.084,.093);
    p.rod(navy,.084,shoulder,elbow,.07);
    p.rod(hi,.083,[x+a*.199,1.924,z-.04],[x+a*.217,1.871,z-.082],.08);
    p.oval(navy,...elbow,.074,.072,.077);
    p.rod(navy,.072,elbow,hand,.05);
    p.oval(rubber,...hand,.053,.064,.06);
    p.rod(navy,.091,[x+a*.095,1.62,z],[x+a*.095,1.571,z-.38]);
    p.rod(navy,.071,[x+a*.095,1.571,z-.38],[x+a*.095,1.215,z-.5]);
  }
}

export function cabin(root,p) {
  const seated=new Parts(), doors=[];
  p.box(dark,0,1.16,-2.262,2.338,.121,2.95);
  p.box(rubber,0,1.982,-.803,2.345,1.497,.092);
  p.box(black,0,2.681,-2.273,2.332,.079,2.712);
  p.box(dark,0,1.645,-3.583,2.313,.325,.396);
  p.box(black,0,1.802,-3.621,2.28,.071,.399);
  p.oval(black,-.651,1.824,-3.498,.276,.108,.142);
  p.box(black,0,1.916,-3.571,.299,.206,.055,-.139);
  p.box(0x364b59,0,1.932,-3.535,.272,.151,.02,-.139);
  const rim=t=>[-.651+.206*Math.cos(t),1.909+.151*Math.sin(t),-3.356-.14*Math.sin(t)];
  p.line(black,.019,Array.from({length:25},(_,j)=>rim(tau*j/24)));
  for(const t of [0,Math.PI,1.5*Math.PI])p.rod(dark,.025,[-.651,1.909,-3.356],rim(t));
  p.rod(black,.058,[-.651,1.909,-3.356],[-.651,1.535,-3.594]);
  for(const s of sides) {
    p.box(black,s*1.153,1.965,-2.328,.124,1.523,.084);
    p.box(red,s*1.147,1.964,-.842,.149,1.541,.143);
    for(const z of [-2.967,-1.561]) {
      p.box(dark,s*.651,1.51,z,.531,.149,.456);
      p.box(dark,s*.651,1.81,z+.192,.511,.611,.144,.101);
      p.box(black,s*.651,2.14,z+.214,.287,.225,.147);
    }
    doors.push(doorLeaf(root,s,-3.636,1.291,true),doorLeaf(root,s,-2.313,1.413,false));
    occupant(seated,s);
  }
  const riders=mount(root,seated,'CAS occupants','trim');
  let operator;
  return (side,open)=>{
    for (const d of doors)d.door.rotation.y=d.s===side ? side*open*1.05 : 0;
    if(side && !operator)operator=root.parent?.getObjectByName('HZS nozzle operator');
    riders.visible=!operator?.visible;
  };
}
