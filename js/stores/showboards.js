import * as THREE from 'three';
import { PRICE, kc } from '../prices.js';
import { relaxed } from '../playrules.js';
import { SHOW_NAME } from './showtags.js';

// The placard shares the stand geometry's inclination. All price sheets and
// the letters on the back of the lounge occupy one atlas and one draw call.
export function showBoards(site, layout, group) {
  const { stands, room:{r} } = layout;
  if (!stands.length || typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  const cols = stands.length>5 ? 2 : 1;
  canvas.width = 512*cols;
  const rows = Math.ceil((stands.length+1)/cols);
  canvas.height = rows * 352;
  const g = canvas.getContext('2d');
  if (!g) return null;
  const pos = [], uv = [];
  function panel(row,u,y,v,w,h,d) {
    const inset = row === stands.length ? .065 : .009;
    const line = Math.floor(row/cols);
    const bottom = 1 - (line+1-inset)/rows, top = 1 - (line+inset)/rows;
    for (const [i,j] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]) {
      pos.push(u+(i-.5)*w, y+j*h, v-j*d);
      uv.push((row%cols+.005+.99*i)/cols, j ? top : bottom);
    }
  }
  function paintCard(st,row) {
    g.save();
    g.translate((row%cols)*512,Math.floor(row/cols)*352);
    g.fillStyle = '#f6f5f0';
    g.fillRect(0,0,512,352);
    g.fillStyle = '#15232d';
    g.fillRect(0,0,512,67);
    g.fillStyle = '#fff';
    g.font = 'bold 22px Arial';
    g.fillText('A U T O S A L O N',32,43);
    g.fillStyle = '#182630';
    g.font = 'bold 48px Arial';
    g.fillText(st.name,32,139,446);
    g.fillStyle = '#bac0bf';
    g.fillRect(32,174,448,2);
    g.fillStyle = '#536068';
    g.font = '25px Arial';
    g.fillText('Prodejní cena',32,224);
    g.fillStyle = '#101a24';
    g.font = 'bold 54px Arial';
    g.fillText(relaxed ? 'Zdarma' : kc(PRICE.showroom[st.kind].price),32,295,445);
    g.restore();
  }
  for (const f of layout.fixtures) {
    const u=r.u0+f.b, v=r.v1-f.a, y=site.floor+.03;
    if (f.t === 'stand') {
      const st = stands[f.slot], row = f.slot;
      paintCard(st,row);
      panel(row,u,y+.977,v+.092,.398,.237,.139);
    } else if (f.t === 'lounge' || f.t === 'loungeCompact') {
      g.save();
      g.translate((stands.length%cols)*512,Math.floor(stands.length/cols)*352);
      // An opaque sign keeps the thin strokes in the lower mip levels.
      g.fillStyle='#10191d';
      g.fillRect(0,0,512,352);
      g.scale(1,3.7);
      g.fillStyle='#fffcf2';
      g.font='bold 74px Arial';
      g.textAlign='center';
      g.fillText(SHOW_NAME,256,75,480);
      g.restore();
      if (f.t === 'loungeCompact') panel(stands.length,u,y+1.79,v+.227,2.2,.41,0);
      else panel(stands.length,u,y+1.91,v+.227,2.88,.537,0);
    }
  }
  if (!pos.length) return null;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  const material = new THREE.MeshBasicMaterial({ map:texture, toneMapped:false });
  const mesh = new THREE.Mesh(geometry,material);
  group.add(mesh);
  return {
    updateCard(st) { paintCard(st,st.slot); texture.needsUpdate = true; },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose(); texture.dispose(); material.dispose();
    },
  };
}
