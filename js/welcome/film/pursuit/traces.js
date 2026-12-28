import {
  BoxGeometry, BufferGeometry, Color, DataTexture, DoubleSide, Float32BufferAttribute,
  InstancedMesh, LinearFilter, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D,
  Sprite, SpriteMaterial,
} from 'three';
import { ease } from '../cut.js';
import { HIT, contact, drives, heading } from './motion.js';

function patch(p, wheel) {
  const { x, z } = wheel.position, a = heading(p);
  return {
    x: p.x - x*Math.sin(a) - z*Math.cos(a),
    z: p.z + x*Math.cos(a) - z*Math.sin(a),
  };
}

// Each tyre lays its own line, including through the spin. Interleave
// the four cars by time so seeking only changes one index range.
function rubber(stage,wheels,floor,own,mobile) {
  const hz = mobile ? 18 : 30;
  const positions = [], colors = [], indices = [], counts = [];
  const previous = new Map();
  for (let frame=0; frame<=4*hz; frame++) {
    const time = 3.75 + frame/hz;
    drives.forEach((drive,k)=>{
      const p = drive(time);
      if (p.skid < .015) return;
      wheels[k].forEach((w,i)=>{
        const q = patch(p,w);
        const prev = previous.get(w);
        previous.set(w,q);
        if (!prev) return;
        const dx = q.x-prev.x, dz = q.z-prev.z, d = Math.hypot(dx,dz);
        if (d < .005) return;
        const half = .105/d;
        const y = floor(q.x,q.z) + .025;
        const index = positions.length/3;
        const alpha = p.skid * (i<2 && p.crash == null ? .28 : .66);
        // Feather both edges and leave a lighter longitudinal groove.
        for (const offset of [-1,-.72,0,.72,1]) {
          positions.push(q.x - offset*dz*half,y,q.z + offset*dx*half);
          colors.push(.02,.016,.015,Math.abs(offset) === 1 ? 0 : offset ? alpha : alpha*.69);
        }
        q.index = index;
        if (prev.index == null) return;
        for (let j=0; j<4; j++) {
          const a = prev.index+j, b = index+j;
          indices.push(a,b,b+1, a,b+1,a+1);
        }
      });
    });
    counts.push(indices.length);
  }
  const geo = own(new BufferGeometry());
  geo.setAttribute('position',new Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new Float32BufferAttribute(colors,4));
  geo.setIndex(indices);
  const mat = own(new MeshBasicMaterial({
    side:DoubleSide, vertexColors:true, depthWrite:false, transparent:true,
    polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-1,
  }));
  const strip = new Mesh(geo,mat);
  strip.name = 'pursuit/rubber';
  strip.renderOrder = -2;
  stage.add(strip);
  return t => {
    const count = counts[Math.min(counts.length-1,Math.floor((t-3.75)*hz))] ?? 0;
    strip.visible = count > 0;
    geo.setDrawRange(0,count);
  };
}

// The haze breaks up in the slipstream. Generate one small, irregular
// density map in memory and reuse it across both rear wheel tracks.
function hazeTexture() {
  const n = 48, data = new Uint8Array(n*n*4);
  for (let i=0; i<n*n; i++) {
    const x = ((i%n)+.5)*2/n-1, y = (Math.floor(i/n)+.5)*2/n-1;
    const cloud = .66 + .18*Math.sin(x*11+y*5)*Math.cos(14*y) + .11*Math.cos(y*26-x*29);
    data.fill(255,i*4,i*4+3);
    data[i*4+3] = 255*cloud*Math.max(0,1-x*x-y*y)**2;
  }
  const texture = new DataTexture(data,n,n);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function haze(stage,wheels,floor,own,mobile) {
  const map = own(hazeTexture()), puffs = [];
  function add(x,z,start,life,dx,dz,dust) {
    const material = own(new SpriteMaterial({
      map, color:dust ? 0xd4cac0 : 0xe7edf4, transparent:true, depthWrite:false,
    }));
    const sprite = new Sprite(material);
    sprite.visible = false;
    stage.add(sprite);
    const y = floor(x,z), phase = puffs.length*2.39;
    puffs.push(t=>{
      const age = t-start, u = age/life;
      sprite.visible = u>0 && u<1;
      if (!sprite.visible) return;
      const size = .64 + 2.85*Math.sqrt(u);
      const spread = age*(1-.5*u);
      sprite.position.set(x+spread*dx,y+.25+u*.88,z+spread*dz);
      sprite.scale.set(size,size*.81,1);
      material.rotation = phase + u*1.12;
      material.opacity = (dust ? .57 : .43)*ease(u,0,.18)*(1-ease(u,.24,1));
    });
  }
  for (const [k,start,end] of [[0,4.14,5.51],[1,5.52,6.99],[2,5.73,6.71]]) {
    for (let i=0; ; i++) {
      const t = start + i*(mobile ? .225 : .132);
      if (t>end) break;
      const p = drives[k](t), q = patch(p,wheels[k][2+i%2]);
      add(q.x,q.z,t,.85+.14*Math.sin(i),p.vx*.18+.37,p.vz*.15+.48*Math.cos(i*3),false);
    }
  }
  for (let i=-1; i<=1; i++) add(contact.x,contact.z,HIT,.88,2.4+i,3.8*i,true);
  return t=>{ for (const puff of puffs) puff(t); };
}

function fragments(stage,floor,own,mobile) {
  const count = mobile ? 12 : 24;
  const geo = own(new BoxGeometry()), mat = own(new MeshStandardMaterial({roughness:.36,metalness:.22}));
  const pieces = own(new InstancedMesh(geo,mat,count));
  pieces.frustumCulled = false;
  pieces.name = 'pursuit/fragments';
  stage.add(pieces);
  const chips = [], pose = new Object3D();
  const colors = [0x232a33,0xa4b4c5,0xe1eaf2,0x235db3,0x36383c];
  const origin = floor(contact.x,contact.z);
  for (let i=0; i<count; i++) {
    const a = i*2.39996, speed = 3 + 4*(.5+.5*Math.sin(i*9.1));
    const vx = 3.7 + speed*Math.cos(a), vz = -.88 + speed*Math.sin(a);
    const vy = 1.15 + 2*(.5+.5*Math.cos(i*7.9));
    const land = (vy + Math.sqrt(vy*vy + 19.62*.57))/9.81;
    const bounce = .32*(land - vy/9.81)*2;
    const size = i%7 ? .056+.04*Math.cos(a) : .195;
    const level = d=>floor(contact.x+vx*d,contact.z+vz*d);
    const road = level(land), rest = level(land+.27*bounce);
    pieces.setColorAt(i,new Color(colors[i%colors.length]));
    chips.push({a,vx,vz,vy,land,bounce,size,road,rest});
  }
  let settled = false;
  return t=>{
    const dt = t-HIT;
    pieces.visible = dt>=0;
    if (dt<0 || (dt>1.5 && settled)) return;
    settled = dt>1.5;
    chips.forEach(({a,vx,vz,vy,land,bounce,size,road,rest},i)=>{
      const h = Math.max(0,Math.min(dt-land,bounce));
      const travel = Math.min(land,dt) + .54*h*(1-.5*h/bounce);
      const x = contact.x+vx*travel, z = contact.z+vz*travel;
      const y = dt<land ? .57+dt*(vy-4.905*dt) : 4.905*h*(bounce-h);
      const base = dt<land ? origin + (road-origin)*dt/land : road + (rest-road)*h/bounce;
      pose.position.set(x,base+.018+y,z);
      pose.rotation.set(Math.sin(16*dt+a)*Math.min(1,y*8),a+travel*10,y*5);
      pose.scale.set(size,.021,size*.48);
      pose.updateMatrix();
      pieces.setMatrixAt(i,pose.matrix);
    });
    pieces.instanceMatrix.needsUpdate = true;
  };
}

export function traces(stage,wheels,floor,own,mobile,reduced) {
  const marks = rubber(stage,wheels,floor,own,mobile);
  const chips = fragments(stage,floor,own,mobile);
  const smoke = reduced ? null : haze(stage,wheels,floor,own,mobile);
  return t => { marks(t); chips(t); smoke?.(t); };
}
