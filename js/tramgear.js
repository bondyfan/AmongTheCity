// Moving components have their own transforms. A long rigid body follows the
// chord between its bogies, each axle follows the actual curve between them.
import * as THREE from 'three';
import { TRAM_BODY, TRACK_HALF, WHEEL_R, RUNNING_Y, AXLE_OFFSET, WIRE_H } from './trambody.js';
import { pathAtExt } from './tramlines.js';
import { C, MAT_PAINT as P, Soup } from './tramgeometry.js';

export function axleGeometry() {
  const s = new Soup(), h = TRACK_HALF;
  s.box(P,-h,h,-.064,.064,-.064,.064,C.bogie);
  for (const sign of [-1,1]) {
    s.lathe('x',sign,[0,0,0],[
      [h-.07,0,C.bogie], [h-.07,WHEEL_R+.014,0x6a6158], [h-.05,WHEEL_R+.014,0x4b4844],
      [h-.039,WHEEL_R,0x92918a], [h+.052,WHEEL_R,0x6e6c63],
      [h+.06,.273,0x373635], [h+.06,.232,0x232326], [h+.044,.205,0x484744],
      [h+.044,.13,0x62625d], [h+.11,.111,C.dark], [h+.11,0],
    ],16);
    const x = sign*.935;
    s.box(P,x-.098,x+.098,-.074,.136,-.144,.144,0x383836);
    s.box(P,x-.086,x+.086,.085,.18,-.34,.34,0x242427);
    s.lathe('x',sign,[x,0,0],[[.099,.077,0x696964],[.12,.068,0x494945],[.12,0]],8);
    for (const off of [-.25,.25]) {
      s.box(P,x-.05,x+.05,-.135,.11,off-.038,off+.038,0x3c3935);
    }
  }
  return s.geometry();
}

// y = 0 on the insulated plinth and 1 at the wire. The mast height is
// independent of chassis pitch and the chord can cut inside a tight curve.
export function collectorGeometry(classic) {
  const s = new Soup(), steel = 0x383837, red = 0x982e22;
  const arm = (a,b,r,col) => s.bar(P,a,b,r,col);
  for (const sign of [-1,1]) {
    if (classic) {
      for (const side of [-1,1]) {
        const elbow = [sign*.39,.48,side*1.04];
        arm([sign*.31,0,side*.14],elbow,.02,red);
        arm(elbow,[sign*.24,.924,side*.096],.016,red);
        arm([sign*.31,0,side*.14],[-sign*.39,.48,side*1.04],.009,steel);
      }
    } else {
      arm([sign*.26,0,.92],[0,.49,-.78],.028,red);
      arm([sign*.16,.49,-.78],[sign*.32,.92,0],.02,steel);
      arm([sign*.19,.053,.68],[sign*.19,.51,-.58],.012,steel);
    }
    arm([sign*.31,.91,0],[sign*.45,.984,0],.018,steel);
    arm([sign*.45,.982,-.15],[sign*.45,.982,.15],.018,steel);
    if (classic) arm([-.41,.48,sign*1.04],[.41,.48,sign*1.04],.021,red);
  }
  if (!classic) arm([-.19,.49,-.78],[.19,.49,-.78],.035,red);
  arm([-.4,.922,0],[.4,.922,0],.024,steel);
  for (const z of [-.13,.13]) {
    s.box(P,-.81,.81,.98,1,z-.025,z+.025,0x55514b);
    for (const side of [-1,1]) arm([side*.81,.987,z],[side*1.03,.89,z],.014,steel);
  }
  return s.geometry();
}

const at = {}, m = new THREE.Matrix4(), base = new THREE.Vector3();
const x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3();
const up = new THREE.Vector3(0,1,0);

export class TramGear {
  constructor(scene, material, count) {
    const pool = (name,geometry,n) => {
      const mesh = new THREE.InstancedMesh(geometry,material,n);
      mesh.name = name;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.count = 0;
      scene.add(mesh);
      return mesh;
    };
    this.axles = pool('tram-axles',axleGeometry(),12*count);
    this.modern = pool('tram-collector-15T',collectorGeometry(false),count);
    this.classic = pool('tram-collector-T3',collectorGeometry(true),count);
    this.pools = [this.axles,this.modern,this.classic];
  }

  begin() { for (const mesh of this.pools) mesh.count = 0; }

  bogie(line, a, yAt) {
    for (let j=-1; j<=1; j+=2) {
      const d = a+j*AXLE_OFFSET;
      pathAtExt(line.P,d,at);
      // A circular tread rolls about the local x axis. At the point of
      // contact its surface normal is vertical on a level track.
      const h = yAt(line,d,at)+RUNNING_Y;
      m.makeRotationY(Math.atan2(-at.dx,-at.dz));
      m.setPosition(at.x,h+WHEEL_R,at.z);
      this.axles.setMatrixAt(this.axles.count++,m);
    }
  }

  collector(body, section, line, nose, yAt) {
    const B = TRAM_BODY[body], a = nose-B.pantograph.at;
    const mesh = body==='T3' ? this.classic : this.modern;
    base.set(0,B.roof+.25,0).applyMatrix4(section);
    pathAtExt(line.P,a,at);
    z.setFromMatrixColumn(section,2); z.y = 0; z.normalize();
    x.crossVectors(up,z);
    const height = yAt(line,a,at)+WIRE_H;
    y.set(at.x-base.x,height-base.y,at.z-base.z);
    m.makeBasis(x,y,z).setPosition(base);
    mesh.setMatrixAt(mesh.count++,m);
  }

  end(visible) {
    for (const mesh of this.pools) {
      if (!visible) mesh.count = 0;
      if (mesh.count) mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    for (const mesh of this.pools) { mesh.removeFromParent(); mesh.geometry.dispose(); mesh.dispose(); }
  }
}
