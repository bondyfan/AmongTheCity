import { BufferGeometry, Float32BufferAttribute, Color, Mesh } from 'three';
import { freezeStatic } from '../scenegraph.js';
import { boards, deckY } from './deck.js';

const palette=[0xb39576,0xb6a08b,0x998874,0xab8b6a,0xb99d80];
const TAU=Math.PI*2;
const tint=new Color(), frost=new Color(0xdce4eb);

// One camera-relative batch per connected deck. All coordinates here are
// [east, south, height] doubles until the local origin has been removed.
export function pierMesh(deck,material,detail,snow,wet) {
  const {rec,rims,triangles}=deck, [x0,z0]=rec.bank;
  const wood=rec.material==='wood', metal=rec.material==='metal';
  const seed=parseInt(rec.id.slice(1),10);
  const c=Math.cos(rec.angle), s=Math.sin(rec.angle);
  const positions=[], colors=[], uv=[], indices=[];
  const base=wood ? palette[seed%palette.length] : metal ? 0x929d9e : 0xb9b5ad;
  const frame=wood && !rec.floating ? 0x695341 : 0x444e53;
  function face(p,hex,shade=1,top=false) {
    const n=positions.length/3;
    tint.setHex(hex).multiplyScalar(shade*(1-wet*(top ? .28 : .12)));
    if (top) tint.lerp(frost,.92*snow);
    for (let j=0;j<p.length;j++) {
      const [x,z,y,u,v]=p[j];
      positions.push(x-x0,y,z-z0);
      colors.push(tint.r,tint.g,tint.b);
      if (top) uv.push(v,u);
      else uv.push(.005,.002);
      if (j>1) indices.push(n,n+j-1,n+j);
    }
  }

  function point([x,z,y]) {
    const u=(x-x0)*c+(z-z0)*s, v=(z-z0)*c-(x-x0)*s;
    const spacing=wood ? .18 : metal ? .8 : 2.4;
    return [x,z,y,u/spacing,v/(wood?3.5:metal ? .8 : 1.75)];
  }

  const thickness=wood ? .075 : metal ? .11 : .26;
  for (const {a,b,c,det} of triangles) {
    const tri=(det>0 ? [a,c,b] : [a,b,c]).map(point);
    if (wood && detail && triangles.length<900) {
      boards(tri,(p,k)=>{
        const shade=1+.09*Math.sin((k+seed)*7.31);
        // Dark end grain and an actual vertical seam down to the ledger.
        const edge=p.filter(v=>Math.abs(v[3]-k)<1e-6);
        if (edge.length===2) {
          const [l,r]=edge;
          face([l,r,lower(r,.034),lower(l,.034)],frame,.68);
        }
        face(p.map(([x,z,y,u,v])=>[x,z,y,u/8,v]),base,shade,true);
      });
    } else {
      if (wood) for (const p of tri) p[3]/=8;
      face(tri,base,1,true);
    }
    face(tri.reverse().map(p=>lower(p,thickness)),frame,.78);
  }

  function lower([x,z,y],d) { return [x,z,y-d]; }
  function beam(a,b,w,h,color) {
    const dx=b[0]-a[0], dz=b[1]-a[1], l=Math.hypot(dx,dz);
    if (l<.01) return;
    const side=([x,z,y],k)=>[x-dz*k/l,z+dx*k/l,y];
    const p=[side(a,w/2),side(b,w/2),side(b,-w/2),side(a,-w/2)];
    face(p,color,1.08);
    for (let i=0;i<4;i++) {
      const l=p[i], r=p[(i+1)%4];
      face([l,r,lower(r,h),lower(l,h)],color,i%2 ? .74 : 1);
    }
    face(p.reverse().map(q=>lower(q,h)),color,.72);
  }
  function cylinder(x,z,lo,hi,r,color,cap) {
    const n=detail===2 ? 10 : detail ? 7 : 5;
    const top=[];
    for (let j=0;j<n;j++) {
      const a=TAU*j/n;
      top.push([x+r*Math.cos(a),z+r*Math.sin(a),hi]);
    }
    for (let j=0;j<n;j++) {
      const a=top[j], b=top[(j+1)%n];
      face([a,b,lower(b,hi-lo),lower(a,hi-lo)],color,1-.085*(j%3));
    }
    if (cap) face(top.reverse(),cap);
  }

  for (const ring of rims) {
    let a=ring.at(-1), run=0, next=.43;
    for (const b of ring) {
      const dx=b[0]-a[0], dz=b[1]-a[1], length=Math.hypot(dx,dz);
      if (length<.001) { a=b; continue; }
      const fx=dx/length, fz=dz/length;
      face([a,b,lower(b,thickness),lower(a,thickness)],wood?0x876b50:base);
      beam(lower(a,thickness),lower(b,thickness),.112,rec.floating ? .25 : .17,frame);
      if (detail) {
        beam(lower(a,.013),lower(b,.013),.061,.035,wood?0xa38a71:0x797e7b);
        if (rec.floating) beam(lower(a,.137),lower(b,.137),.153,.086,0x252928);
      }
      while (next<run+length) {
        const t=(next-run)/length;
        const x=a[0]+dx*t, z=a[1]+dz*t, level=a[3]+(b[3]-a[3])*t;
        next+=rec.floating ? 5.2 : wood ? 2.85 : 4;
        const side=Number.isFinite(deckY(deck,x-fz*.18,z+fx*.18)) ? 1 : -1;
        const px=x-side*fz*.105, pz=z+side*fx*.105;
        const y=deckY(deck,px,pz);
        if (!Number.isFinite(y)) continue;
        const r=wood ? .106 : .149;
        const raised=detail && Math.hypot(x-x0,z-z0)>2.1;
        const top=y+(raised ? .19 : -.04);
        cylinder(px,pz,level-1.6,top,r,wood && !rec.floating?0x68503b:0x485157,wood?0xa18b71:0x757e80);
        if (detail) {
          cylinder(px,pz,level-.16,level+.098,r+.003,0x414333);
          cylinder(px,pz,y-.192,y-.122,r+.011,0x383e41);
        }
        if (raised) {
          cylinder(px,pz,top-.074,top-.038,r+.006,0x42484a);
          if (!wood || rec.floating) cylinder(px,pz,top,top+.035,r+.022,0x576369,0x879193);
          else if (detail===2) cylinder(px,pz,top,top+.003,.061,frame,0x8e765d);
          if (detail===2) {
            // Through-bolt and washer on the outer face of the steel strap.
            const u=px+side*fz*(r+.01), v=pz-side*fx*(r+.01);
            beam([u-fx*.024,v-fz*.024,top-.035],[u+fx*.024,v+fz*.024,top-.035],.023,.04,0xa9a89a);
          }
        }
      }
      run+=length;
      a=b;
    }
  }
  const geo=new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new Float32BufferAttribute(colors,3));
  geo.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const mesh=new Mesh(geo,material);
  mesh.name='OSM pier '+rec.id;
  mesh.position.set(x0,0,z0);
  mesh.castShadow=detail>0;
  mesh.receiveShadow=true;
  return freezeStatic(mesh);
}
