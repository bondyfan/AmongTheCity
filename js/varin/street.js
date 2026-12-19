import * as T from 'three';

import { frontage, inDoorway } from './site.js';
const { x, z, c, s } = frontage;
let shop;

export function byDoor(p, y) {
  return !!shop?.visible && Math.abs(y - shop.position.y) <= 1.15 && inDoorway(p);
}

function art(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function front() {
  const root = new T.Group();
  root.name = 'Maison Sélène';
  root.rotation.y = -Math.atan2(s, c);
  const wood = new T.MeshStandardMaterial({ color:0x492436, roughness:.74 });
  const trim = new T.MeshStandardMaterial({ color:0xba8650, metalness:.24 });
  const dark = new T.MeshStandardMaterial({ color:0x291e2a });
  const stone = new T.MeshStandardMaterial({ color:0x736766 });
  const neon = new T.MeshBasicMaterial({ color:0xffac79 });
  const cube = new T.BoxGeometry();
  function box(mat, u, v, d, w, h, t) {
    const m = new T.Mesh(cube, mat);
    m.position.set(u,v,d);
    m.scale.set(w,h,t);
    m.receiveShadow = true;
    root.add(m);
    return m;
  }
  const panels = [];
  function panel(map, u, v, d, w, h) {
    const mat = new T.MeshBasicMaterial({ map });
    panels.push(mat);
    const m = new T.Mesh(new T.PlaneGeometry(w,h),mat);
    m.position.set(u,v,d);
    root.add(m);
  }
  // Opaque fluted glass. Nothing behind the door is in the city scene.
  const glass = art(400,540,(g,w,h)=>{
    const glow = g.createRadialGradient(w/2,115,10,w/2,142,395);
    glow.addColorStop(0,'#ffb377');
    glow.addColorStop(.4,'#c43c51');
    glow.addColorStop(1,'#461d3e');
    g.fillStyle = glow;
    g.fillRect(0,0,w,h);
    for(let i=0;i<w;i+=10){
      g.fillStyle = 'rgba(255,220,172,.09)'; g.fillRect(i,0,4,h);
      g.fillStyle = 'rgba(60,0,51,.14)'; g.fillRect(i+5,0,3,h);
    }
    g.strokeStyle='#ffcc87'; g.lineWidth=3;
    g.strokeRect(14,14,w-28,h-28);
    for(let i=0;i<5;i++){
      g.beginPath();g.ellipse(200,265,80,209,(i-2)*.34,0,2*Math.PI);g.stroke();
    }
    g.fillStyle='#ffdfab';g.font='italic 100px Georgia';g.textAlign='center';g.fillText('S',200,293);
  });
  box(wood,0,1.51,.07,5.72,3.54,.18);
  box(dark,0,1.31,.172,1.38,2.64,.08);
  box(wood,0,1.29,.216,1.16,2.52,.045);
  box(stone,0,.025,.31,1.48,.16,.51);
  box(stone,0,-.238,.79,5.75,.48,1.58);
  box(trim,.43,1.17,.304,.046,.53,.065);
  for(const a of [-1,1]){
    box(dark,1.7*a,1.54,.184,1.76,2.19,.075);
    panel(glass,1.7*a,1.54,.235,1.58,2.02);
    box(trim,1.7*a,.43,.236,1.81,.062,.14);
    box(wood,2.7*a,1.4,.155,.19,2.88,.21);
    for(const offset of [.58,.799,2.59,2.71])box(trim,offset*a,1.36,.259,.022,2.55,.026);
    box(neon,.682*a,1.41,.263,.032,2.36,.025);
  }
  panel(art(256,308,(g,w,h)=>{
    g.fillStyle='#391527'; g.fillRect(0,0,w,h);
    g.strokeStyle='#dfa974'; g.lineWidth=5;g.strokeRect(7,7,w-14,h-14);
    g.fillStyle='#ffe0b6';g.font='67px Georgia';g.textAlign='center';
    g.fillText('18+',128,149);g.font='25px Georgia';g.fillText('PRIVÉ',128,212);
  }),0,1.63,.244,.66,.8);
  box(dark,0,2.982,.23,5.72,.655,.24);
  panel(art(1536,168,(g,w,h)=>{
    g.fillStyle='#26152a';g.fillRect(0,0,w,h);
    g.strokeStyle='#b58759';g.lineWidth=3;g.strokeRect(6,5,w-12,h-10);
    g.textAlign='center';g.fillStyle='#ffe6b4';g.shadowColor='#ff6861';g.shadowBlur=13;
    g.font='102px Georgia';g.fillText('M A I S O N    S É L È N E',w/2,119);
    g.font='53px Georgia';for(const u of [95,w-95])g.fillText('✧',u,102);
  }),0,2.98,.356,5.62,.602);
  box(wood,0,3.353,.22,5.78,.11,.58);
  box(neon,0,2.645,.286,5.56,.026,.13);
  const glow = new T.MeshBasicMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    map:art(128,128,g=>{
      const a=g.createRadialGradient(64,64,0,64,64,64);
      a.addColorStop(0,'#ff744d');a.addColorStop(1,'#c4325800');g.fillStyle=a;g.fillRect(0,0,128,128);
    })});
  const spill = new T.Mesh(new T.PlaneGeometry(5.6,3.3),glow);
  spill.rotation.x=-Math.PI/2;
  spill.position.set(0,.018,1.35);
  root.add(spill);
  root.userData.light = night=>{
    glow.opacity = .39*night;
    neon.color.setRGB(1+night*3,.42+night,.25+night*.44);
    wood.emissive.setRGB(.055*night,.009*night,.015*night);
    panels.forEach((m,i)=>m.color.setScalar(.85+night*(i===3?.85:.34)));
  };
  return root;
}

export function updateFront(scene, world, p, night) {
  const dist = (p.x-x)**2 + (p.z-z)**2;
  if (dist > 145**2) {
    if (shop) shop.visible = false;
    return;
  }
  if (!shop) {
    shop = front();
    scene.add(shop);
    // The terrain falls 39 cm between the pavement and this row of houses.
    // Continue the pavement under the sill so feet and shadows meet the mesh.
    world.varinFloor = (u,v,maxY)=>{
      if (!shop.visible || Math.abs(u-x)>4 || Math.abs(v-z)>4) return -Infinity;
      const along = (u-x)*c + (v-z)*s, out = (v-z)*c - (u-x)*s;
      if (Math.abs(along)>2.875 || out<0 || out>1.58) return -Infinity;
      const y = shop.position.y + (Math.abs(along)<.74 && out<.57 ? .105 : .002);
      return y <= maxY ? y : -Infinity;
    };
  }
  shop.visible = true;
  shop.position.set(x,world.heightAt(x-s*1.65,z+c*1.65),z);
  shop.userData.light(night);
}
