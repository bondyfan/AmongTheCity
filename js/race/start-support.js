import * as THREE from 'three';
import { mergeGeometries } from '../../libs/BufferGeometryUtils.js';

// A few of the fans film over their neighbour's shoulder. The others
// wave luminous relay sticks. These are actual props, never point lights.
export function streetSupport(root,rows) {
  const people=rows.flatMap(row=>row.people);
  const items=[],pieces=[];
  let count=0;
  function box(colour,x,y,z,w,h,d,gain=1) {
    const g=new THREE.BoxGeometry(w,h,d).translate(x,y,z);
    const c=new THREE.Color(colour).multiplyScalar(gain);
    const rgb=new Float32Array(3*g.attributes.position.count);
    for(let i=0;i<rgb.length;i+=3) c.toArray(rgb,i);
    g.setAttribute('color',new THREE.BufferAttribute(rgb,3));
    pieces.push(g);
    count+=g.attributes.position.count;
  }
  for(const [index,light] of [[1,0x33faff],[5,0],[9,0xff2557],[12,0],[15,0x36ffbe],
    [18,0],[21,0xff2557],[24,0],[27,0x46d5ff]]) {
    const person=people[index];
    if (!person.grip) continue;
    const start=count;
    if (light) {
      box(0x171628,0,0,0,.033,.15,.033);
      box(light,0,.215,0,.036,.3,.036,2.4);
      box(0xffffff,0,.075,0,.038,.018,.038);
    } else {
      box(0x10121e,0,.042,0,.082,.16,.017);
      box(0x85e2f9,0,.042,.01,.073,.15,.004);
      box(0x576379,-.016,.093,-.012,.041,.045,.009);
      box(0xf1fcff,.017,.1,-.011,.019,.019,.008,4);
    }
    person.support=light ? 'stick' : 'phone';
    items.push({person,start,end:count,index,light});
  }
  if (!items.length) return;
  const geometry=mergeGeometries(pieces);
  const pos=geometry.attributes.position;
  pos.setUsage(THREE.DynamicDrawUsage);
  const rest=pos.array.slice();
  const mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false}));
  mesh.frustumCulled=false;
  root.add(mesh);
  const q=new THREE.Quaternion(),tilt=new THREE.Euler(),hand=new THREE.Vector3(),v=new THREE.Vector3();
  return (time,station)=>{
    mesh.visible=station;
    if (!station) return;
    for(const {person:p,start,end,index,light} of items) {
      const sway=Math.sin(index+time*4.8);
      p.grip(hand).multiplyScalar(p.group.scale.x).applyQuaternion(p.group.quaternion).add(p.group.position);
      q.setFromEuler(tilt.set(.08,p.group.rotation.y,sway*(light ? .48 : .06),'YXZ'));
      for(let i=start;i<end;i++) {
        v.fromArray(rest,3*i).applyQuaternion(q).add(hand);
        pos.setXYZ(i,v.x,v.y,v.z);
      }
    }
    pos.needsUpdate=true;
  };
}
