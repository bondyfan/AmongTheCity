import { BufferGeometry, Color, Float32BufferAttribute, MeshStandardMaterial, Vector3 } from 'three';
import { mount } from '../people-frames.js';

// Swept tapered locks around the existing Rocketbox hairline. Dimensions
// below are in millimetres in the respective heads' bind frames.
function locks(tint) {
  const pos = [], colors = [], indices = [];
  const color = new Color(tint);
  const x = new Vector3(), y = new Vector3(), d = new Vector3();
  const sides = 5, steps = 9;
  function strand(path, width, tone) {
    const points = [];
    for (let i=0;i<=steps;i++) points.push(new Vector3(...path(i/steps)));
    x.set(1,0,0);
    for (let i=0;i<=steps;i++) {
      const t = i/steps, p = points[i];
      d.subVectors(points[Math.min(i+1,steps)],points[Math.max(0,i-1)]).normalize();
      y.crossVectors(d,x).normalize();
      x.crossVectors(y,d).normalize();
      const r = width*Math.pow(Math.sin(Math.PI*t),.52)*(1.31-.7*t);
      const start = pos.length/3;
      for (let j=0;j<sides;j++) {
        const a = j*Math.PI*2/sides + t*.75;
        const u = r*Math.cos(a), v = r*.78*Math.sin(a);
        pos.push((p.x+x.x*u+y.x*v)*.001,(p.y+x.y*u+y.y*v)*.001,(p.z+x.z*u+y.z*v)*.001);
        const k = tone*(.68+.46*Math.sin(t*3.1))*(j%2 ? 1.15 : .76);
        colors.push(color.r*k,color.g*k,color.b*k);
        if (!i) continue;
        const b = start+j, c = start+(j+1)%sides;
        indices.push(b-sides,c-sides,b,c-sides,c,b);
      }
    }
  }
  // A continuous underlayer meets the scalp between the fine locks.
  // Sink its perimeter under the hairline, leaving the temples exposed.
  function roots(deep) {
    for (let i=0;i<=36;i++) {
      const t=i/36, a=-.74+3.17*t;
      for (let j=0;j<=64;j++) {
        const u=(j-32)/32, wave=Math.sin(j*2.39+4*a);
        const falloff=Math.min(1,t*11,(1-t)*8,(1-Math.abs(u))*12);
        const r=.827+falloff*(.214+.017*wave);
        const lat=Math.sqrt(1-u*u*.975);
        const n=pos.length/3, k=.74+.24*wave+.07*Math.cos(j*.81);
        pos.push(.082*u*r,1.698+lat*.115*r*Math.cos(a),-.026+lat*deep*r*Math.sin(a));
        colors.push(color.r*k,color.g*k,color.b*k);
        if (i && j) indices.push(n-66,n-1,n,n-66,n,n-65);
      }
    }
  }
  function finish() {
    const g = new BufferGeometry();
    g.setAttribute('position',new Float32BufferAttribute(pos,3));
    g.setAttribute('color',new Float32BufferAttribute(colors,3));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
  }
  return { roots, strand, finish };
}

function swept(long) {
  const { roots, strand, finish } = locks(long ? 0x352319 : 0x432d24);
  roots(long ? .132 : .114);
  for (let i=0;i<420;i++) {
    const row = Math.floor(i/60);
    const u = (i%60-29.5+.47*Math.sin(i*1.93))/30;
    const phase = i*3.47, spread = Math.sqrt(1-u*u*.96);
    strand(t=>{
      const a = -.856 + row*.385 + Math.sin(phase)*.091 + t*(.9+.20*Math.cos(phase));
      const f = Math.sin(t*Math.PI);
      const root = row===0 ? .852 : .911;
      const r = root + f*(.173+.035*Math.cos(phase+4*t)) + t*.051;
      const x = 82*u*r + f*(3*Math.cos(phase+5*t)+8*Math.cos(a)+Math.max(0,-a)*18);
      const y = 1698 + spread*115*r*Math.cos(a) + 2*Math.sin(phase+7*t);
      const z = -24 + spread*(long ? 132 : 114)*r*Math.sin(a);
      return [x,y,z];
    },(i%3 ? 2.29 : 1.16)+.78*Math.sin(phase),.94+.45*Math.cos(i*2.35));
  }
  return finish();
}

function tied(knot) {
  const { strand, finish } = locks(knot ? 0x38211a : 0x50291d);
  for (let i=0;i<76;i++) {
    const a = i*2.4, r = 1+.17*Math.sin(a*7);
    if (knot) {
      strand(t=>{
        const theta = a+t*2.34, v = t*3.14;
        return [r*54*Math.sin(v)*Math.cos(theta),1620+r*47*Math.sin(v)*Math.sin(theta),176-48*Math.cos(v)];
      },i%4 ? 6 : 3,.88+.42*Math.cos(i));
    } else {
      strand(t=>{
        const y = 1660-(198+38*Math.sin(i))*t, wave = 12*Math.sin(16*t+a);
        const u = 18+20*Math.sin(t*2.43);
        return [(u+wave)*Math.cos(a)+14*Math.sin(t*7),y,
          159+32*Math.sin(t*2.9)+(u+wave)*Math.sin(a)-12*Math.cos(12*t)];
      },i%3 ? 7 : 3,1.08+.5*Math.cos(i));
    }
  }
  for (let i=0;i<54;i++) {
    const s = i%2 ? 1 : -1;
    const a = i*3.89;
    strand(t=>{
      const u = Math.sin(t*3.14);
      const z = 8 + t*142;
      return [s*(50+23*u+4*Math.sin(6*t+a)-26*t*t),
        1655+29*Math.sin(a)+23*u-41*t,z];
    },1.36+.7*Math.cos(a),1.2+.49*Math.sin(a));
  }
  return finish();
}

export function hairpiece(mesh, id, knot) {
  if (id!=='m08' && id!=='m01' && id!=='f02') return;
  const geometry = id==='f02' ? tied(knot) : swept(id==='m01');
  const material = new MeshStandardMaterial({ vertexColors:true, roughness:.74, envMapIntensity:.35 });
  const piece = mount(mesh,geometry,material,'Prameny vlasů');
  piece.accessory.castShadow = mesh.castShadow;
  piece.accessory.receiveShadow = true;
  return piece;
}
