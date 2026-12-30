import { Box3, Vector3 } from 'three';
import { upload } from './geometry.js';

// Keep the lens visible even when its projected strip covers less than one
// sample. These points share the city's depth test and do not spend a cone
// or a light-grid slot. Use the actual lit geometry, including damaged cars.
const centres = new WeakMap();
const at = new Vector3();

function clusters({position,cfx}) {
  const cached=centres.get(position);
  if (cached && cached.version===position.version && cached.fx===cfx &&
      cached.fxVersion===cfx.version) return cached.lenses;
  const boxes=[new Box3(),new Box3(),new Box3(),new Box3()];
  for (let i=0;i<cfx.count;i++) {
    const tail=cfx.getZ(i)===1;
    if (!tail && cfx.getY(i)<=0) continue;
    boxes[(tail ? 2 : 0)+Number(position.getX(i)>0)].expandByPoint(at.fromBufferAttribute(position,i));
  }
  const lenses=[];
  boxes.forEach((box,i)=>{
    if (box.isEmpty()) return;
    const point=box.getCenter(new Vector3());
    point.z=i<2 ? box.min.z : box.max.z;
    lenses.push({point,rear:i>=2});
  });
  centres.set(position,{version:position.version,fx:cfx,fxVersion:cfx.version,lenses});
  return lenses;
}

export class VehicleLenses {
  count=0;
  data=new Float32Array(128*7);

  collect(g,out,k,brake,tails) {
    const x=out[k+12], y=out[k+13], z=out[k+14];
    const d2=x*x+y*y+z*z;
    if (d2>=240*240) return;
    const dx=out[k+8], dz=out[k+10];
    const lit=out[k+20]>0;
    for (const {point:p,rear} of clusters(g.attributes)) {
      if (!lit && !rear) continue;
      const lx=x+p.x*out[k]+p.y*out[k+4]+p.z*dx;
      const ly=y+p.x*out[k+1]+p.y*out[k+5]+p.z*out[k+9];
      const lz=z+p.x*out[k+2]+p.y*out[k+6]+p.z*dz;
      if (rear && d2<24*24) tails.push({x:lx,y:ly,z:lz,dx,dz,brake,lit,carDistance2:d2});
      const facing=(rear ? -1 : 1)*(lx*dx+ly*out[k+9]+lz*dz)/Math.max(.1,Math.hypot(lx,ly,lz));
      if (facing<=.08) continue;
      const t=Math.min(1,(facing-.08)/.72);
      const gain=t*t*(3-2*t);
      const i=this.count++*7;
      if (i>=this.data.length) {
        const next=new Float32Array(this.data.length*2);
        next.set(this.data);
        this.data=next;
      }
      const a=this.data;
      this.dirty=true;
      a[i]=lx; a[i+1]=ly; a[i+2]=lz;
      a[i+3]=rear ? 4 : 3; a[i+4]=lit ? gain : 0; a[i+5]=gain*brake;
    }
  }

  draw(device,pass) {
    if (!this.count) return;
    if(this.dirty) {
      this.buffer=upload(device,this.buffer,this.data.subarray(0,this.count*7),GPUBufferUsage.VERTEX);
      this.dirty=false;
    }
    pass.setVertexBuffer(0,this.buffer);
    pass.draw(6,this.count);
  }
}

export const vehiclePoint = /* wgsl */ `
  if (point.w>=3.) {
    let tail=point.w>3.5;
    let pixels=.5*frame.weather.z*sqrt(frame.eye.w)/clip.w;
    let projected=pixels*select(.17,.14,tail);
    let radius=clamp(projected,2.,12.);
    let area=min(1.,2.8*projected*projected/(radius*radius));
    let unresolved=smoothstep(9.,41.,d);
    let fade=(1.-smoothstep(148.,230.,d))*(1.-smoothstep(frame.haze.w,frame.zenith.w,d));
    let strength=frame.lamps.w*area*fade*smoothstep(.08,.38,frame.ambient.w);
    let head=vec3f(.887,.922,1.)*frame.lamps.x*tint.x*(.085+.75*unresolved);
    let rear=vec3f(1.,.012,.005)*(frame.lamps.y*tint.x+.52*tint.y)*(.025+.63*unresolved);
    clip+=vec4f(st*(2.*radius*clip.w)/frame.weather.zw,0.,0.);
    return Speck(clip,st,vec4f(select(head,rear,tail)*strength,3.));
  }
`;
