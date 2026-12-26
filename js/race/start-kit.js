import * as THREE from 'three';
import { avatar } from '../characters/avatars.js';
import { MOBILE } from '../mobile.js';
import { shoePanels, trainers } from './start-trainers.js';

// The front row shares one race atlas. Start with the bank's resident tiles,
// then sharpen the faces in the actual camera shot, including on phones.
// Never replace a pedestrian's material or hold their full texture in VRAM.
export const CAST=[
  ['m08','f01','m12','f11','m20','m10','m01','f09','m06','f14'],
  ['m06','f03','m11','m04','f13','m10','f01','m12','m20','f05'],
  ['f14','m08','m01','f05','m07','f09','m20','m11','f11','m04'],
];

function sheet(width,height) {
  const c=document.createElement('canvas');
  c.width=width;c.height=height;
  const g=c.getContext('2d');
  const map=new THREE.CanvasTexture(c);
  map.flipY=false;
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  return {g,map};
}
function tile(g,av,x,y,w,h) {
  g.drawImage(av.tile.image,...av.meta.tile,x,y,w,h);
}
async function sharp(g,av,x,y,w,h) {
  const img=new Image();
  img.src='assets/people/'+av.meta.atlas;
  try {
    await img.decode();
    g.clearRect(x,y,w,h);
    g.drawImage(img,x,y,w,h);
  } catch { /* retain the resident tile */ }
}

// The fp02 outfit has a continuous outer panel with two complete legs
// underneath. Shorten only that panel and its lining in the race copy,
// leaving the separately skinned thighs below the yoke as the two cuffs.
export function fitShorts(positions,v,u,y) {
  const outer=(u<310 || u>714) && y>540 && y<660;
  const lining=u>317 && u<707 && y>818 && y<925;
  const h=positions[v*3+1];
  if ((outer || lining) && h<.87) positions[v*3+1]=.87-(.87-h)*.31;
}

// Two original racing jerseys. All artwork is painted in fabric coordinates.
function jersey(g,x,number) {
  const dark='#101422', white='#f9f7ec', dye=number ? '#04af93' : '#f12851';
  g.save();
  g.translate(x,0);
  g.scale(1024/1792,768/1280);
  const bar=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(x,y,w,h);};
  shoePanels(bar,dye,dark,white);
  for(const [x,s] of [[10,1],[1014,-1]]) {
    bar(x,542,s*298,185,dark);
    bar(x,715,s*298,3,white);
    bar(x,721,s*298,6,dye);
    bar(x+s*162,549,s*12,166,dye);
    bar(x+s*179,549,s*4,166,white);
  }
  bar(318,819,388,106,dark);
  g.beginPath();
  g.moveTo(351,0);g.lineTo(672,0);g.lineTo(672,290);g.lineTo(709,290);
  g.lineTo(709,527);g.lineTo(671,527);g.lineTo(671,817);g.lineTo(354,817);
  g.lineTo(354,527);g.lineTo(317,527);g.lineTo(317,290);g.lineTo(351,290);
  g.closePath();g.clip();
  bar(310,0,410,820,dye);
  for (const [x,s] of [[311,1],[713,-1]]) {
    bar(x,0,59*s,820,dark);
    bar(x+s*65,0,4*s,820,white);
  }
  for(const y of [146,704]) {
    bar(300,y,420,12,dark);
    bar(300,y+16,420,3,white);
  }
  bar(350,0,324,78,dark);
  bar(350,744,324,73,dark);
  for(const [y,k] of [[423,1],[470,-1]]) {
    g.save();
    g.translate(512,y);
    g.scale(1,k);
    g.transform(1,0,-.17,1,0,0);
    bar(-118,85,236,63,dark);
    for(let i=-6;i<6;i++) for(let j=0;j<2;j++) {
      if ((i+j)%2===0) bar(16*i,156+16*j,16,16,white);
      else bar(16*i,156+16*j,16,16,dark);
    }
    g.font='italic 1000 52px system-ui';
    g.textAlign='center';g.fillStyle=white;
    g.fillText(number ? 'ATC 02' : 'ATC 01',0,136,208);
    g.restore();
  }
  // Knit and soft folds at the waist.
  for(let i=0;i<818;i+=3) bar(310,i,410,1,'rgba(8,18,36,.12)');
  for (const y of [92,211,658,748]) {
    const fold=g.createLinearGradient(380,y-28,382,y+21);
    fold.addColorStop(0,'#0000');fold.addColorStop(.57,'#12101b42');
    fold.addColorStop(.73,'#fff2');fold.addColorStop(1,'#0000');
    bar(310,y-28,410,49,fold);
  }
  g.restore();
}

export function raceKit(lineup) {
  const w=MOBILE ? 336 : 448,h=w*5/7;
  const crowd=sheet(4*w,4*h), team=sheet(MOBILE ? 1536 : 2048,MOBILE ? 576 : 768);
  if (MOBILE) team.g.scale(.75,.75);
  const body=avatar('fp02'), head=avatar('f04');
  const cast=[...new Set(lineup.flat())];
  cast.forEach((av,i)=>tile(crowd.g,av,(i%4)*w,(i>>2)*h,w,h));
  function paint(g,bodyImage,headImage) {
    for(let i=0;i<2;i++) {
      const x=i*1024;
      g.drawImage(bodyImage,x,0,1024,768);
      if (i) {
        // Heads use the right 3/7 of every avatar tile.
        const a=1024*4/7;
        g.clearRect(x+a,0,1024-a,768);
        g.drawImage(headImage,a,0,1024-a,768,x+a,0,1024-a,768);
      }
      jersey(g,x,i);
    }
    team.map.needsUpdate=true;
  }
  const layer=av=>{
    const c=document.createElement('canvas');
    c.width=1024;c.height=768;
    tile(c.getContext('2d'),av,0,0,c.width,c.height);
    return c;
  };
  const base=layer(body), portrait=layer(head);
  paint(team.g,base,portrait);
  Promise.all([sharp(base.getContext('2d'),body,0,0,1024,768),sharp(portrait.getContext('2d'),head,0,0,1024,768)])
    .then(()=>{team.g.clearRect(0,0,2048,768);paint(team.g,base,portrait);});
  // Bound simultaneous image decodes. A single upload after the front row.
  const queue=[...new Set(lineup[1])];
  async function load() {
    while(queue.length) {
      const av=queue.shift(), i=cast.indexOf(av);
      await sharp(crowd.g,av,(i%4)*w,(i>>2)*h,w,h);
    }
  }
  Promise.all([load(),load()]).then(()=>{crowd.map.needsUpdate=true;});
  return {body,head,shoes:trainers(body.rig),team:team.map,crowd:crowd.map,cast,lineup};
}
