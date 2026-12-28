import { Frustum, Matrix4, Sphere, Vector3 } from 'three';
import { RearView } from './rear-view.js';

// A facade normally contains dozens of coplanar windows. Cache the pane
// triangles in world space, including chunk decoding and instance transforms.
// Only the projected coverage and reflected frustum depend on the camera.
const cache=new WeakMap();
const a=new Vector3(), b=new Vector3(), c=new Vector3(), normal=new Vector3();
const local=new Matrix4(), matrix=new Matrix4();
const reach=62;

// Changing LOD or repairing a wreck removes the whole group. Its glass
// still has a parent, but can no longer receive a reflected view.
function liveReceiver(object,camera) {
  if (!object.count && object.isInstancedMesh) return false;
  if (!object.material.visible || !object.layers.test(camera.layers)) return false;
  for (let node=object;node;node=node.parent) {
    if (!node.visible) return false;
    if (node.isScene) return true;
  }
  return false;
}

export function windowFaces(o,kind) {
  const g=o.geometry, {position,uv}=g.attributes;
  const version=position.version, revision=o.instanceMatrix?.version;
  const prev=cache.get(o);
  if (prev && prev.g===g && prev.kind===kind && prev.position===position && prev.version===version &&
      prev.index===g.index && prev.indexVersion===g.index?.version && prev.uv===uv && prev.uvVersion===uv?.version &&
      prev.revision===revision && prev.count===o.count && prev.world.equals(o.matrixWorld)) return prev.faces;
  const faces=[];
  const index=g.index;
  const total=index?.count ?? position.count;
  const vertex=i=>index ? index.getX(i) : i;
  for(let k=0;k<(o.isInstancedMesh ? o.count : 1);k++) {
    if(o.isInstancedMesh) {
      o.getMatrixAt(k,local);
      matrix.multiplyMatrices(o.matrixWorld,local);
    } else matrix.copy(o.matrixWorld);
    for(let i=0;i+2<total;i+=3) {
      const first=vertex(i);
      if(kind===14) {
        const style=Math.round(uv.getX(first)*16);
        if(style!==5 && style!==10) continue;
      }
      if(kind===15 && uv.getX(first)===uv.getX(vertex(i+1)) && uv.getX(first)===uv.getX(vertex(i+2))) continue;
      a.fromBufferAttribute(position,first).applyMatrix4(matrix);
      b.fromBufferAttribute(position,vertex(i+1)).applyMatrix4(matrix);
      c.fromBufferAttribute(position,vertex(i+2)).applyMatrix4(matrix);
      normal.crossVectors(b.sub(a),c.sub(a));
      const area=normal.length()*.5;
      if(area<.032 || Math.abs(normal.y)>.16*area) continue;
      normal.y=0;
      normal.normalize();
      b.add(a); c.add(a);
      faces.push({a:a.clone(),b:b.clone(),c:c.clone(),n:normal.clone(),offset:-normal.dot(a),
        center:a.clone().add(b).add(c).multiplyScalar(1/3), area});
    }
  }
  cache.set(o,{g,kind,position,version,index,indexVersion:index?.version,uv,uvVersion:uv?.version,
    revision,count:o.count,world:o.matrixWorld.clone(),faces});
  return faces;
}

const bounds=new Sphere();
const crop=new Matrix4(), flip=new Matrix4();
const clamp=x=>Math.max(-1,Math.min(1,x));

export class WindowViews {
  enabled=true;
  previous=new Map();
  views=[];
  active=[];
  params=new Float32Array(32);
  rear=new RearView();
  eye=new Vector3();
  frustum=new Frustum();

  track(o) {
    const attr=o.geometry.attributes;
    if(o.userData?.interiorMirror) this.previous.set(o,33);
    else if(o.userData?.shopWindow) this.previous.set(o,9);
    else if(attr.aLit && attr.aHome) this.previous.set(o,8);
    else if(attr.uv1 && attr.uv && attr.color && !attr.surf && o.material?.isMeshLambertMaterial) {
      const key=o.material.customProgramCacheKey?.();
      if(key?.startsWith('atc-landmark-')) this.previous.set(o,14);
      else if(key?.startsWith('atc-facade-')) this.previous.set(o,15);
    }
  }

  prepare(camera,projection,settings,lens,pixels=1280) {
    const eye=this.eye.copy(camera.position);
    const candidates=[];
    this.active.length=0;
    this.params.fill(0);
    this.frustum.setFromProjectionMatrix(projection);
    // Last frame's visible receivers avoid a second scene walk. Positions,
    // reflected objects, poses and clipping always come from this frame.
    const tier=settings.preset==='custom' ? settings.customBase : settings.preset;
    if(this.enabled && tier!=='low') for(const [object,kind] of this.previous) {
      if(!liveReceiver(object,camera)) continue;
      if(!object.isInstancedMesh) {
        const g=object.geometry;
        if(!g.boundingSphere) g.computeBoundingSphere();
        bounds.copy(g.boundingSphere).applyMatrix4(object.matrixWorld);
        if(bounds.distanceToPoint(eye)>reach) continue;
      }
      for(const f of windowFaces(object,kind)) {
        const d2=f.center.distanceToSquared(eye);
        if(d2>reach*reach) continue;
        const distance=f.n.dot(eye)+f.offset;
        if(distance<.18) continue;
        // Project before the perspective divide. A partially clipped triangle
        // close to the camera uses the full viewport conservatively.
        const m=projection.elements;
        const depth=p=>m[3]*p.x+m[7]*p.y+m[11]*p.z+m[15];
        const da=depth(f.a),db=depth(f.b),dc=depth(f.c);
        if(Math.max(da,db,dc)<.15) continue;
        let x0=-1,x1=1,y0=-1,y1=1;
        if(Math.min(da,db,dc)>.15) {
          a.copy(f.a).applyMatrix4(projection);
          b.copy(f.b).applyMatrix4(projection);
          c.copy(f.c).applyMatrix4(projection);
          x0=clamp(Math.min(a.x,b.x,c.x)); x1=clamp(Math.max(a.x,b.x,c.x));
          y0=clamp(Math.min(a.y,b.y,c.y)); y1=clamp(Math.max(a.y,b.y,c.y));
          if(x1-x0<.003 || y1-y0<.003) continue;
        } else if(this.frustum.planes.some(plane=>plane.distanceToPoint(f.a)<0 &&
          plane.distanceToPoint(f.b)<0 && plane.distanceToPoint(f.c)<0)) continue;
        let group=candidates.find(v=>v.n.dot(f.n)>.99993 && Math.abs(v.n.dot(f.center)+v.offset)<.19);
        if(!group) {
          group={n:f.n,offset:f.offset,distance,score:0,x0:1,x1:-1,y0:1,y1:-1};
          candidates.push(group);
        }
        const solidAngle=f.area*distance/Math.max(.05,d2*Math.sqrt(d2));
        const score=Math.min((x1-x0)*(y1-y0)*.5,solidAngle*camera.projectionMatrix.elements[5]**2);
        group.score+=score*(kind===33 ? 8 : kind===15 ? .16 : 1)/(1+d2*.00063);
        group.x0=Math.min(group.x0,x0); group.x1=Math.max(group.x1,x1);
        group.y0=Math.min(group.y0,y0); group.y1=Math.max(group.y1,y1);
      }
    }
    this.previous.clear();
    for(const g of candidates) {
      // Compare in eye space. A small normal error at a distant world
      // origin must not defeat hysteresis between adjacent window rows.
      if(this.views.some(v=>v.normal.dot(g.n)>.9999 &&
        Math.abs(v.normal.dot(eye)+v.offset-g.distance)<.19)) g.score*=1.23;
    }
    candidates.sort((a,b)=>b.score-a.score);
    const limit=tier==='ultra'||tier==='high'?2:1;
    for(const g of candidates) {
      const i=this.active.length;
      if(i>=limit || g.score<(i===0 ? .008 : .044)) break;
      const view=this.views[i]??={frustum:new Frustum(),normal:new Vector3(),draws:[],matrix:new Matrix4()};
      view.draws.length=0;
      view.normal.copy(g.n); view.offset=g.offset;
      const {x,z}=g.n;
      const sx=2/(g.x1-g.x0+.05),sy=2/(g.y1-g.y0+.05);
      const tx=-(g.x0+g.x1)*.5*sx,ty=-(g.y0+g.y1)*.5*sy;
      this.params.set([x,0,z,g.distance,sx,sy,tx,ty],i*8);
      flip.set(1-2*x*x,0,-2*x*z,-2*g.offset*x, 0,1,0,0,
        -2*x*z,0,1-2*z*z,-2*g.offset*z, 0,0,0,1);
      crop.set(sx,0,0,tx, 0,sy,0,ty, 0,0,1,0, 0,0,0,1);
      view.matrix.multiplyMatrices(crop,projection).multiply(flip);
      view.frustum.setFromProjectionMatrix(view.matrix);
      this.active.push(view);
    }
    this.views.length=this.active.length;
    if(this.rear.prepare(lens && liveReceiver(lens,camera) ? lens : null,
        camera,projection,tier,pixels,performance.now())) {
      this.rear.matrix.toArray(this.params,16);
      this.active.push(this.rear);
    }
  }

  intersects(o,worldSphere) {
    if(!this.active.length || o.isSprite || o.material?.transparent || o.material?.userData?.grassFade ||
        o.material?.isShaderMaterial || o.geometry.attributes.up01 || o.geometry.attributes.laid) return 0;
    const g=o.isInstancedMesh || o.isSkinnedMesh ? o : o.geometry;
    // Some streaming pools explicitly disable culling. Their bounding sphere
    // can still describe the vehicles from a much earlier simulation tick.
    if(o.isInstancedMesh && !o.frustumCulled) return (1<<this.active.length)-1;
    if(worldSphere) return this.sphereMask(worldSphere);
    if(!g.boundingSphere) g.computeBoundingSphere();
    bounds.copy(g.boundingSphere).applyMatrix4(o.matrixWorld);
    return this.sphereMask(bounds);
  }

  sphereMask(bounds) {
    if(bounds.radius<.055 || bounds.center.distanceToSquared(this.eye)>(84+bounds.radius)**2) return 0;
    let mask=0;
    for(let i=0;i<this.active.length;i++) {
      const v=this.active[i];
      if((v.rear || v.normal.dot(bounds.center)+v.offset+bounds.radius>.04) &&
          v.frustum.intersectsSphere(bounds)) mask|=1<<i;
    }
    return mask;
  }
}
