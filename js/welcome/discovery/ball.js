import { CircleGeometry, Color, Float32BufferAttribute, IcosahedronGeometry,
  Mesh, MeshBasicMaterial, MeshLambertMaterial, Vector3 } from 'three';
import { audioGraph, gainAt, panAt } from '../../audio.js';

const R = .116, DRAG = 1.65;

// Twelve dark patches at the corners of the parent icosahedron. Vertex
// colours keep the spin legible without loading a texture or making a canvas.
function football() {
  const geo = new IcosahedronGeometry(R, 5);
  const points = geo.attributes.position, colours = [];
  const gold = new Color(0xffbf22), navy = new Color(0x102039);
  const centre = new Vector3(), v = new Vector3();
  const phi = (1+Math.sqrt(5))/2;
  const corners = [];
  for (const a of [-1,1]) for (const b of [-phi,phi]) {
    corners.push(new Vector3(0,a,b),new Vector3(a,b,0),new Vector3(b,0,a));
  }
  for (const c of corners) c.normalize();
  for (let i = 0; i < points.count; i += 3) {
    centre.set(0,0,0);
    for (let j = 0; j < 3; j++) centre.add(v.fromBufferAttribute(points,i+j));
    centre.normalize();
    const colour = corners.some(c=>c.dot(centre)>.94) ? navy : gold;
    for (let j = 0; j < 3; j++) colours.push(colour.r,colour.g,colour.b);
  }
  geo.setAttribute('color',new Float32BufferAttribute(colours,3));
  const mesh = new Mesh(geo,new MeshLambertMaterial({vertexColors:true}));
  mesh.name = 'welcome-football';
  return mesh;
}

function contactShadow() {
  const geo = new CircleGeometry(.19,16).rotateX(-Math.PI/2);
  const colour = new Float32Array(geo.attributes.position.count * 4);
  colour[3] = 1;
  geo.setAttribute('color',new Float32BufferAttribute(colour,4));
  return new Mesh(geo,new MeshBasicMaterial({transparent:true,vertexColors:true,depthWrite:false}));
}

// A short hollow impact through the existing effects bus, including mute.
function tap({x,z}, strength) {
  const graph = audioGraph();
  if (!graph) return;
  const {ctx,exterior} = graph, t = ctx.currentTime;
  const src = ctx.createOscillator(), gain = ctx.createGain(), pan = ctx.createStereoPanner();
  pan.pan.value = panAt(x,z);
  src.type = 'triangle';
  src.frequency.setValueAtTime(255,t);
  src.frequency.exponentialRampToValueAtTime(78,t+.065);
  gain.gain.setValueAtTime(gainAt(.24*strength,x,z,20),t);
  gain.gain.exponentialRampToValueAtTime(.0001,t+.105);
  src.connect(gain).connect(pan).connect(exterior);
  src.onended = () => { src.disconnect(); gain.disconnect(); pan.disconnect(); };
  src.start(t);
  src.stop(t+.11);
}

export function makeBall(root, world, start) {
  const mesh = football(), shade = contactShadow();
  const p = mesh.position, axis = new Vector3();
  root.add(mesh,shade);
  let vx = 0, vz = 0, vy = 0, ground = world.walkY(start.x,start.z);
  p.set(start.x,ground+R,start.z);
  function drawShadow() {
    const h = Math.max(0,p.y-ground-R);
    shade.position.set(p.x,ground+.012,p.z);
    shade.scale.setScalar(1+h);
    shade.material.opacity = .58/(1+4*h);
  }
  drawShadow();

  function kick(dx,dz,speed,lift) {
    const length = Math.hypot(dx,dz);
    if (!length) return;
    const k = (speed ?? Math.sqrt(2*DRAG*length))/length;
    vx = dx*k; vz = dz*k; vy = lift;
    tap(p,Math.min(1,k*length/8));
  }

  // Rolling resistance is integrated over distance, including the last
  // fraction of a step. Only the ball's own probe may be pushed by the city.
  function step(dt) {
    const speed = Math.hypot(vx,vz);
    if (!speed && !vy) return;
    const next = Math.max(0,speed-DRAG*dt);
    if (speed) {
      const d = (speed+next)*.5*Math.min(dt,speed/DRAG);
      p.x += d*vx/speed;
      p.z += d*vz/speed;
      mesh.rotateOnWorldAxis(axis.set(vz/speed,0,-vx/speed),d/R);
      vx *= next/speed; vz *= next/speed;
      const x = p.x, z = p.z;
      if (world.collide(p,R,{interior:true,aboveY:p.y})) {
        const nx = p.x-x, nz = p.z-z, len2 = nx*nx+nz*nz;
        const into = vx*nx+vz*nz;
        if (len2 > 1e-10 && into < 0) {
          vx -= 1.56*into*nx/len2;
          vz -= 1.56*into*nz/len2;
          tap(p,.32);
        }
      }
      ground = world.walkY(p.x,p.z);
    }
    p.y += vy*dt-4.905*dt*dt;
    vy -= 9.81*dt;
    if (p.y <= ground+R) {
      p.y = ground+R;
      if (vy < -1.1) tap(p,Math.min(.5,-vy*.13));
      vy = vy < -.75 ? -vy*.52 : 0;
    }
  }

  return {
    p, kick,
    get speed() { return Math.hypot(vx,vz); },
    get height() { return p.y-ground-R; },
    update(dt) {
      if (!vx && !vz && !vy) return;
      const n = Math.ceil(dt*Math.max(40,Math.hypot(vx,vz)/.16));
      for (let i = 0; i < n; i++) step(dt/n);
      drawShadow();
    },
    dispose() {
      for (const o of [mesh,shade]) {
        o.removeFromParent();
        o.geometry.dispose();
        o.material.dispose();
      }
    },
  };
}
