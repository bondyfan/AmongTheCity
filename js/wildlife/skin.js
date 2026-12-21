import * as THREE from 'three';

// Short tapered locks in a small repeatable pelt. UVs follow the long axis
// of each section, so the grain turns down the shins, ears and tail.
let pelt;
export function coat() {
  if (pelt) return pelt;
  const n = 256, data = new Uint8Array(n * n * 4).fill(255);
  let seed = 539;
  const rand = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
  for (let i = 0; i < 16000; i++) {
    const x = rand()*n, y = rand()*n, len = 4+rand()*22, tilt = rand()*3-1.5;
    const c = 140 + rand()*115;
    for (let j = 0; j < len; j++) {
      const t = j/len;
      const p = 4*(((x+j)&255) + n*((y + t*tilt + n)&255));
      const v = data[p] + (c-data[p]) * Math.sin(Math.PI*t);
      data[p] = data[p+1] = data[p+2] = v;
    }
  }
  // The texel at the origin also serves the eyes, feet and antlers.
  data[0] = data[1] = data[2] = 255;
  const map = new THREE.DataTexture(data, n, n);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipMapLinearFilter;
  map.needsUpdate = true;
  pelt = new THREE.MeshStandardMaterial({ vertexColors:true, map, roughness:.92 });
  return pelt;
}

// One indexed skin. All coordinates here use (right, up, forward).
export class Skin {
  constructor() {
    this.vertices = [];
    this.colors = [];
    this.uv = [];
    this.bones = [];
    this.weights = [];
    this.indices = [];
  }

  vertex(x,y,f,color,bone,u,v) {
    this.vertices.push(x,y,-f);
    this.colors.push(color.r,color.g,color.b);
    this.uv.push(u,v);
    if (Array.isArray(bone)) {
      this.bones.push(bone[0],bone[1],0,0);
      this.weights.push(1-bone[2],bone[2],0,0);
    } else {
      this.bones.push(bone,0,0,0);
      this.weights.push(1,0,0,0);
    }
  }

  // Closed sections. A folded V coordinate mirrors the pelt across the
  // belly without splitting normals at the seam.
  sweep(rows,n,point) {
    const start = this.vertices.length/3;
    for (let j=0; j<rows; j++) {
      for (let i=0; i<n; i++) {
        const a = i*2*Math.PI/n;
        point(j, Math.sin(a), Math.cos(a), Math.min(i,n-i)*2/n);
        if (!j) continue;
        const p = start+j*n+i, q = start+j*n+(i+1)%n;
        this.indices.push(p-n,q-n,p, q-n,q,p);
      }
    }
    const end = start+(rows-1)*n;
    for (let i=1; i<n-1; i++) this.indices.push(start,start+i+1,start+i, end,end+i,end+i+1);
  }

  // Sagittal profiles run from rump to muzzle. The bottom and top may
  // be at different depths, allowing a real undercut below the jaw.
  body(rows) {
    this.profile = rows = smooth(rows);
    this.sweep(rows.length,20,(j,s,c,v) => {
      const [bottomF,bottom,topF,top,width,tint,bone] = rows[j];
      const t = (1+c)/2;
      this.vertex(s*width,bottom+(top-bottom)*t,bottomF+(topF-bottomF)*t,
        colorAt(tint,c),bone,j*.06,v);
    });
  }

  // Solve the head surface in profile space. Facial features follow the
  // curve of the cheek, even on the bear's rounded forehead.
  cheek(y,f) {
    let lastF, lastX;
    for (const [lowF,low,highF,high,width] of this.profile) {
      const t=(y-low)/(high-low);
      if (t<0 || t>1) continue;
      const at=lowF+(highF-lowF)*t;
      const x=2*width*Math.sqrt(t*(1-t));
      if (at>=f && lastF<f) return lastX+(x-lastX)*(f-lastF)/(at-lastF);
      lastX=x;
      lastF=at;
    }
    return lastX;
  }

  // Tapered cross sections normal to a curved axis. Parallel transport
  // keeps antler tines and bent legs from flipping between sections.
  tube(rows,n=8,furry=false,round=false) {
    if (round) rows=smooth(rows);
    const centres = rows.map(([x,y,f]) => new THREE.Vector3(x,y,-f));
    const across = new THREE.Vector3(1,0,0), up = new THREE.Vector3();
    let u = 0;
    this.sweep(rows.length,n,(j,s,c,v) => {
      if (v===0) {
        const axis = centres[Math.min(rows.length-1,j+1)].clone().sub(centres[Math.max(0,j-1)]).normalize();
        if (Math.abs(across.dot(axis)) > .9999) across.set(0,1,0);
        up.crossVectors(across,axis).normalize();
        across.crossVectors(axis,up).normalize();
        if (j) u += centres[j].distanceTo(centres[j-1])*1.9;
      }
      const [x,y,f,w,d,tint,bone] = rows[j];
      const a = s*w, b = c*d;
      this.vertex(x+across.x*a+up.x*b, y+across.y*a+up.y*b, f-across.z*a-up.z*b,
        colorAt(tint,across.y*s+up.y*c), bone, furry ? u : 0, furry ? v*.55 : 0);
    });
  }

  oval(x,y,f,w,h,d,tint,bone,n=8) {
    const rows = [];
    for (let i=0; i<=n/2; i++) {
      const a = .02 + i*(Math.PI-.04)*2/n;
      rows.push([x,y,f-d*Math.cos(a),w*Math.sin(a),h*Math.sin(a),tint,bone]);
    }
    this.tube(rows,n);
  }

  finish(scale) {
    const geo = new THREE.BufferGeometry();
    geo.setIndex(this.indices);
    geo.setAttribute('position',new THREE.Float32BufferAttribute(this.vertices,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(this.colors,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(this.uv,2));
    geo.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(this.bones,4));
    geo.setAttribute('skinWeight',new THREE.Float32BufferAttribute(this.weights,4));
    geo.scale(scale,scale,scale);
    geo.computeVertexNormals();
    return geo;
  }
}

// Belly, flank and saddle. Keep a distinct border to lighter underfur.
function colorAt(tint, elevation) {
  if (!Array.isArray(tint)) return new THREE.Color(tint);
  const [bottom,mid,top] = tint;
  return new THREE.Color(mid).lerp(new THREE.Color(elevation<0 ? bottom : top),
    Math.min(1, Math.max(0,elevation<0 ? -elevation*2.7-1.36 : elevation*1.35-.26)));
}

// Catmull-Rom midpoints round the profile without changing section centres.
// Interpolate skin weights to preserve soft bends through joint transitions.
function smooth(rows) {
  const result=[];
  for (let i=0;i<rows.length-1;i++) {
    const a=rows[i-1]??rows[i], b=rows[i], c=rows[i+1], d=rows[i+2]??c;
    const r=[];
    for (let k=0;k<5;k++) r.push((-a[k]+9*b[k]+9*c[k]-d[k])/16);
    r.push([-1,0,1].map(t=>colorAt(b[5],t).lerp(colorAt(c[5],t),.5)));
    const b0=b[6], b1=c[6];
    const [parent,child]=Array.isArray(b0) ? b0 : Array.isArray(b1) ? b1 : [b0,b1];
    const weight=bone=>Array.isArray(bone) ? bone[2] : Number(bone===child);
    r.push([parent,child,(weight(b0)+weight(b1))/2]);
    result.push(b,r);
  }
  result.push(rows[rows.length-1]);
  return result;
}
