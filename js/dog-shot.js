import { Matrix4, Ray, Vector3 } from 'three';
import { PLAYER_SCALE } from './config.js';
import { dogRig, dogPose, POSE_SIZE } from './dog-rig.js';
import { dogShape } from './dog-shape.js';

// Use the moving silhouette, including the gap under the belly. Only skin
// geometry on a shot whose ray actually crosses the dog's bounding sphere.
const ray = new Ray(), centre = new Vector3(), hit = new Vector3();
const root = new Matrix4(), pose = new Float32Array(POSE_SIZE);
const bind = new Vector3(), second = new Vector3(), bone = new Matrix4();
const shapes = new WeakMap();

function poseVertices(d, now) {
  let shape = shapes.get(d.breed);
  if (!shape) {
    const rig = dogRig(d.breed), mesh = dogShape(rig,true);
    const vertices = Array.from({length:mesh.attributes.position.count},()=>new Vector3());
    shapes.set(d.breed, shape = {rig,mesh,vertices});
  }
  const {rig,mesh,vertices} = shape;
  const {position,skinWeight,skinIndex} = mesh.attributes;
  if (shape.dog===d && shape.time===now) return shape;
  shape.dog = d;
  shape.time = now;
  dogPose(pose,root,rig,d,now,(d.tint%157)*.041);
  for (let i=0;i<vertices.length;i++) {
    bind.fromBufferAttribute(position,i);
    vertices[i].copy(bind).applyMatrix4(bone.fromArray(pose,16*skinIndex.getX(i)));
    const weight = skinWeight.getY(i);
    if (weight) vertices[i].lerp(second.copy(bind).applyMatrix4(bone.fromArray(pose,16*skinIndex.getY(i))),weight);
  }
  return shape;
}

export function dogRay(d, o, dir, limit, now) {
  if (d.dead) return Infinity;
  const scale = PLAYER_SCALE*d.breed.size;
  ray.origin.copy(o); ray.direction.copy(dir);
  // The rig can lift all paws onto a raised pavement.
  const bound = scale+.3;
  centre.set(d.x,d.gy+.35*scale,d.z);
  if (ray.origin.distanceToSquared(centre) > (limit+bound)**2 ||
      ray.distanceSqToPoint(centre) > bound*bound) return Infinity;
  root.makeRotationY(d.h).setPosition(d.x,d.gy,d.z).invert();
  ray.applyMatrix4(root);
  ray.origin.multiplyScalar(1/scale);
  const {mesh,vertices:v} = poseVertices(d,now);
  const ix = mesh.index.array;
  let nearest = Infinity;
  for (let i=0;i<ix.length;i+=3) {
    if (ray.intersectTriangle(v[ix[i]],v[ix[i+1]],v[ix[i+2]],false,hit)) {
      nearest = Math.min(nearest,ray.origin.distanceToSquared(hit));
    }
  }
  return Math.sqrt(nearest)*scale;
}

// The regular shot ray already handles buildings, ground, cars and people.
// Fence panels (including intact gates) live in separate contact grids.
export function dogCover(world,o,dir,limit) {
  const plots = world?.gardens?.contacts, custom = world?.gardenContacts;
  if (!plots && !custom) return;
  const p = {}, band = {};
  const steps = Math.ceil(limit/.05);
  for (let i=0;i<=steps;i++) {
    const t = Math.min(limit,i*.05);
    p.x = o.x+dir.x*t; p.z = o.z+dir.z*t;
    band.yLo = band.yHi = o.y+dir.y*t;
    if (plots?.collide(p,.003,band) || custom?.collide(p,.003,band)) return t;
  }
}
