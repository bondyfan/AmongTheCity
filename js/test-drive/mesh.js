import * as THREE from 'three';

export const WHITE=0xf5f2e9, RED=0xda253b, BLUE=0x1558bb, NAVY=0x142536, MINT=0x31dbbc;
export function random(seed=12) {
  return ()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
}

// One draw per finish, with metres in local coordinates for float precision.
export class Batch {
  constructor(map,lit=true) {
    this.map=map; this.lit=lit;
    this.xyz=[]; this.rgb=[]; this.index=[]; this.uv=[];
    this.color=new THREE.Color();
  }
  quad(a,b,c,d,hex=WHITE,u=0,v=0,s=1,t=1) {
    const n=this.xyz.length/3, rgb=this.color.setHex(hex);
    this.xyz.push(...a,...b,...c,...d);
    for(let i=0;i<4;i++)this.rgb.push(rgb.r,rgb.g,rgb.b);
    this.index.push(n,n+1,n+2,n,n+2,n+3);
    if(this.map)this.uv.push(u,v,s,v,s,t,u,t);
  }
  box(x,y,z,w,h,d,hex,rx=1,rz=0) {
    const p=(a,b,c)=>[x+rx*a*w/2-rz*c*d/2,y+b*h/2,z+rz*a*w/2+rx*c*d/2];
    const a=p(-1,-1,1),b=p(1,-1,1),c=p(1,1,1),e=p(-1,1,1);
    const f=p(-1,-1,-1),g=p(1,-1,-1),i=p(1,1,-1),j=p(-1,1,-1);
    this.quad(a,b,c,e,hex);
    this.quad(b,g,i,c,hex);
    this.quad(g,f,j,i,hex);
    this.quad(f,a,e,j,hex);
    this.quad(e,c,i,j,hex);
    this.quad(a,f,g,b,hex);
  }
  mount(group,name,shadow=false) {
    if(!this.index.length)return;
    const geo=new THREE.BufferGeometry();
    geo.setIndex(this.index);
    geo.setAttribute('position',new THREE.Float32BufferAttribute(this.xyz,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(this.rgb,3));
    if(this.map)geo.setAttribute('uv',new THREE.Float32BufferAttribute(this.uv,2));
    geo.computeVertexNormals();
    const Mat=this.lit?THREE.MeshStandardMaterial:THREE.MeshBasicMaterial;
    const m=new THREE.Mesh(geo,new Mat({vertexColors:true,map:this.map??null,side:THREE.DoubleSide}));
    m.name=name;
    m.receiveShadow=this.lit;
    m.castShadow=shadow;
    group.add(m);
    return m;
  }
}

function canvas(w,h) {
  const c=document.createElement('canvas');
  c.width=w; c.height=h;
  return c.getContext('2d');
}
function texture(g,tile=false) {
  const map=new THREE.CanvasTexture(g.canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  if(tile) map.wrapS=map.wrapT=THREE.RepeatWrapping;
  return map;
}

export function grain(road=false) {
  const g=canvas(512,512),rand=random(), pixels=g.createImageData(512,512);
  for(let i=0;i<pixels.data.length;i+=4) {
    const x=(i/4%512)/512;
    const wear=road?Math.max(0,1-Math.abs(x-.5)*3.2):0;
    const n=218+70*(rand()-.5)-43*wear;
    pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=n;
    pixels.data[i+3]=255;
  }
  g.putImageData(pixels,0,0);
  if(road) {
    for(let i=0;i<130;i++) {
      const x=256+(rand()-.5)*250,y=rand()*512;
      g.fillStyle='rgba(20,22,25,.07)';
      g.fillRect(x,y,rand()*3,rand()*120);
    }
    for(const x of [3,495]) {
      g.fillStyle='rgba(235,231,224,.8)';
      g.fillRect(x,0,1,512);
    }
  } else {
    for(let i=0;i<4000;i++) {
      g.fillStyle=rand()<.5?'rgba(75,93,26,.36)':'rgba(248,226,124,.3)';
      g.fillRect(rand()*512,rand()*512,rand()*2,rand()*6);
    }
  }
  return texture(g,true);
}

export function signs() {
  const g=canvas(1024,1024),batch=new Batch(texture(g),false);
  const rows=[
    ['BRNO    /    AUTODROM','#0d3156','#f5fbff'],['MORAVA   MOTORSPORT','#1460cc','#fff'],
    ['ATC     PERFORMANCE','#142635','#3cf2ce'],['VÝJEZD    /    6 ★','#ba162c','#fff'],
    ['BOXOVÁ   ULIČKA','#123862','#fff'],['MEZIČAS     01','#0b2342','#fff'],
    ['MEZIČAS     02','#0b2342','#fff'],['BRNO   •   3 698 m','#0e394f','#3cffcf'],
    ['200','#faf9f2','#182333'],['150','#faf9f2','#182333'],['100','#faf9f2','#182333'],['50','#faf9f2','#182333'],
    ['❯  ❯  ❯','#192331','#fff277'],['❮  ❮  ❮','#192331','#fff277'],['START  /  CÍL','#fff','#103870'],
    ['VJEZD DO BOXŮ','#155cb4','#fff'],
  ];
  // Match each UV interval to its physical aspect so the distance boards
  // remain legible as the renderer selects coarser mip levels.
  const aspect=i=>i>=8 && i<=11 ? 104 : i===12 || i===13 ? 205 : 996;
  rows.forEach(([text,bg,fg],i)=>{
    const y=i*64;
    g.fillStyle=bg;g.fillRect(0,y,1024,64);
    g.fillStyle=fg;g.textAlign='center';g.textBaseline='middle';
    g.font='italic 900 51px Arial, sans-serif';
    g.save();
    g.translate(512,y+34);
    g.scale((aspect(i)*.88)/g.measureText(text).width,1);
    g.fillText(text,0,0);
    g.restore();
  });
  const put=(i,x,y,z,w,h,nx,nz)=>{
    const a=x-nz*w*.5,b=z+nx*w*.5,c=x+nz*w*.5,d=z-nx*w*.5;
    const r=aspect(i)/2048;
    batch.quad([a,y,b],[c,y,d],[c,y+h,d],[a,y+h,b],0xffffff,.5-r,1-(i+.98)/16,.5+r,1-(i+.02)/16);
  };
  return {batch,put};
}
