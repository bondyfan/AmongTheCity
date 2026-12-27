import { BufferGeometry, Color, Float32BufferAttribute, Uint8BufferAttribute, Vector3 } from 'three';
import { rng } from './seeded.js';

const palette = new Map();
function linear(hex) {
  if (typeof hex !== 'number') return hex;
  if (!palette.has(hex)) palette.set(hex, new Color(hex));
  return palette.get(hex);
}
export function fade(a, b, x) {
  const u = Math.min(1, Math.max(0, (x-a)/(b-a)));
  return u*u*(3-2*u);
}
export function mix(a,b,u) {
  return linear(a).clone().lerp(linear(b),u);
}

// Ring order follows the spine towards the tail, or down a limb.
// A station holds [x,y,z, halfWidth,halfDepth, joint or [a,b,weight]].
export const BACK = [1,0], DOWN = [0,1], RUFF = [-.71,-.704];

function midpoint(a,b) {
  if (a===b) return a;
  if (typeof a==='number' && typeof b==='number') return [a,b,.5];
  const [first,second] = Array.isArray(a) ? a : b;
  const weight = x => Array.isArray(x) ? x[2] : +(x===second);
  return [first,second,.5*(weight(a)+weight(b))];
}

function smooth(stations) {
  const result = [];
  for (let i=1; i<stations.length; i++) {
    const a=stations[i-1], b=stations[i], prev=stations[i-2] || a, next=stations[i+1] || b;
    const ring=[];
    for (let k=0;k<5;k++) ring.push((9*(a[k]+b[k])-prev[k]-next[k])/16);
    ring.push(midpoint(a[5],b[5]));
    result.push(a,ring);
  }
  result.push(stations.at(-1));
  return result;
}

export function shepherdMesh(close) {
  const points=[], colors=[], uv=[], indices=[], joints=[], weights=[], tufts=[];
  const random = rng(514731), undercoat = rng(113);
  function vertex(x,y,z,skin,dye,rough,tint) {
    const [a,b,w] = Array.isArray(skin) ? skin : [skin,0,0];
    points.push(x,y,z);
    joints.push(a,b,0,0);
    weights.push(1-w,w,0,0);
    const color=linear(dye);
    // Pigment variation stays fixed in bind space under moving limbs.
    const shade=close && rough>.8 ? .88+.24*undercoat() : 1;
    colors.push(color.r*shade,color.g*shade,color.b*shade);
    // The WebGPU dog shader reads these as instance tint strength and roughness.
    uv.push(tint,rough);
  }

  function loft(stations,dye,{axis=BACK,n=close?16:6,rough=.91,round=false,
    warp,fur,tint=rough>.8 ? .16 : 0}={}) {
    const rings=close && round ? smooth(stations) : stations;
    const start=points.length/3;
    for (let i=0; i<rings.length; i++) {
      const [cx,cy,cz,rx,ry,skin]=rings[i];
      for (let j=0; j<n; j++) {
        const angle=j*2*Math.PI/n, u=Math.cos(angle), v=Math.sin(angle);
        let x=cx+u*rx, y=cy+axis[0]*v*ry, z=cz+axis[1]*v*ry;
        if (warp) [x,y,z]=warp(x,y,z,u,v,i);
        const color=typeof dye==='function' ? dye(x,y,z,u,v,i) : dye;
        vertex(x,y,z,skin,color,rough,tint);
        const k=start+i*n+j;
        if (i) {
          const next=j+1===n ? k+1-n : k+1;
          indices.push(k-n,next-n,k, k,next-n,next);
        }
        if (close && fur && i && i<rings.length-1) {
          const flow=fur(x,y,z,u,v);
          if (flow && random()<flow[3]) {
            tufts.push([k,flow]);
            if (flow[3]>.85) tufts.push([k,flow]);
          }
        }
      }
    }
    const last=start+(rings.length-1)*n;
    for (let i=1;i<n-1;i++) indices.push(start,start+i+1,start+i,last,last+i,last+i+1);
  }

  function oval(joint,dye,x,y,z,rx,ry,rz,rough=.91,warp,n=close?10:6) {
    const rings=[], count=close?6:3;
    for (let i=0;i<count;i++) {
      const a=(i/(count-1)-.5)*2.87;
      rings.push([x,y,z+rz*Math.sin(a),rx*Math.cos(a),ry*Math.cos(a),joint]);
    }
    loft(rings,dye,{rough,warp,n});
  }

  // Comb tapered locks along the surface. Keep their root normal and skin
  // weights so highlights follow the coat, even under a moving shoulder.
  function comb(normals) {
    const normal=new Vector3(), tangent=new Vector3(), across=new Vector3();
    for (const [k,[dx,dy,dz]] of tufts) {
      normal.fromArray(normals,3*k);
      tangent.set(dx,dy,dz);
      const length=tangent.length()*(.43+.48*random());
      across.crossVectors(normal,tangent);
      if (across.lengthSq()<1e-8) continue;
      across.normalize();
      tangent.crossVectors(across,normal).addScaledVector(across,random()*.42-.21);
      tangent.multiplyScalar(length).addScaledVector(normal,length*(.08+.18*random()));
      const width=(.016+.038*random())*length, shade=.71+.53*random();
      const base=points.length/3;
      for (let i=-1;i<=1;i++) {
        const value=i ? shade : shade*1.09;
        for (let j=0;j<3;j++) {
          const q=k*3+j;
          points.push(points[q]+(i ? across.getComponent(j)*width*i-normal.getComponent(j)*.0004 : tangent.getComponent(j)));
          normals.push(normals[q]);
          colors.push(colors[q]*value);
        }
        uv.push(uv[k*2],uv[k*2+1]);
        for (let j=0;j<4;j++) {
          joints.push(joints[4*k+j]);
          weights.push(weights[4*k+j]);
        }
      }
      indices.push(base,base+1,base+2);
    }
  }

  function geometry() {
    const g=new BufferGeometry();
    g.setAttribute('position',new Float32BufferAttribute(points,3));
    g.setIndex(indices);
    g.computeVertexNormals();
    if (tufts.length) {
      const normals=Array.from(g.attributes.normal.array);
      comb(normals);
      g.setAttribute('position',new Float32BufferAttribute(points,3));
      g.setAttribute('normal',new Float32BufferAttribute(normals,3));
      g.setIndex(indices);
    }
    g.setAttribute('color',new Float32BufferAttribute(colors,3));
    g.setAttribute('uv',new Float32BufferAttribute(uv,2));
    g.setAttribute('skinIndex',new Uint8BufferAttribute(joints,4));
    g.setAttribute('skinWeight',new Float32BufferAttribute(weights,4));
    return g;
  }
  return {close,loft,oval,geometry};
}
