import * as THREE from 'three';
import { PRICE, kc } from '../prices.js';
import { relaxed } from '../playrules.js';
import { SHOW_NAME } from './showtags.js';

// Two readable faces per model, matching floor inlays and a desk sign.
// Everything shares one texture and one draw call per furnished showroom.
export function showBoards(site, layout, group, ceiling) {
  const { stands, room:{r,D} } = layout;
  if (!stands.length || typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  const rows = stands.length + 2;
  canvas.height = rows * 128;
  const g = canvas.getContext('2d');
  if (!g) return null;
  const pos = [], uv = [];
  function quad(row, a,b,c,d, solid = false) {
    const bottom = 1 - (row+.98)/rows, top = 1 - (row+.02)/rows;
    for (const [v,x,y] of [[a,0,bottom],[b,1,bottom],[c,1,top],[a,0,bottom],[c,1,top],[d,0,top]]) {
      pos.push(...v);
      uv.push(...(solid ? [.5,top] : [x,y]));
    }
  }
  g.textAlign = 'center';
  g.fillStyle = '#17252f';
  g.fillRect(0,0,canvas.width,canvas.height);
  function board(u,v,row,title,subtitle) {
    const top = row*128, y = Math.min(ceiling-.26,site.floor+2.99);
    g.fillStyle = '#faffff';
    g.font = subtitle ? 'bold 40px Arial' : 'bold 72px Arial';
    g.fillText(title,256,top+(subtitle?56:86),478);
    g.fillStyle = '#74e6ce';
    g.fillRect(0,top+116,512,10);
    if (subtitle) {
      g.font = 'bold 31px Arial';
      g.fillText(subtitle,256,top+98);
    }
    for (const s of [1,-1]) {
      const l=u-s*1.35, h=u+s*1.35;
      quad(row,[l,y-.65,v],[h,y-.65,v],[h,y,v],[l,y,v]);
      for (const dx of [-1,1]) {
        const x=u+dx;
        quad(row,[x,y,v],[x+s*.018,y,v],[x+s*.018,ceiling+.3,v],[x,ceiling+.3,v],true);
      }
    }
  }
  g.fillStyle='#414e58';
  g.fillRect(0,0,512,128);
  g.strokeStyle='#74e6ce'; g.lineWidth=3;
  g.strokeRect(9,7,494,114);
  for (const st of stands) {
    const u=r.u0+st.b, v=r.v1-st.a, y=site.floor+.044;
    board(u,v,st.slot+1,st.name,relaxed ? 'Zdarma' : kc(PRICE.showroom[st.kind].price));
    const a=Math.min(r.v1,v+2.93), b=Math.max(r.v0,v-2.93);
    quad(0,[u-1.6,y,a],[u+1.6,y,a],[u+1.6,y,b],[u-1.6,y,b]);
  }
  if (layout.staff.length && D >= 9) board(r.u0+layout.staff[0].b,r.v1-layout.staff[0].a,rows-1,SHOW_NAME);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  const material = new THREE.MeshBasicMaterial({ map:texture, toneMapped:false });
  const mesh = new THREE.Mesh(geometry,material);
  group.add(mesh);
  return { dispose() {
    mesh.removeFromParent();
    geometry.dispose(); texture.dispose(); material.dispose();
  }};
}
