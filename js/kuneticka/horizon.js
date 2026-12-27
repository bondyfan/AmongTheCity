import { Mesh, MeshLambertMaterial, MathUtils, Sphere, Vector3 } from 'three';
import { hash2, Kit, LandmarkSink } from '../landmarkskit.js';
import { CHUNK } from '../config.js';
import { region } from '../regions.js';
import { castle } from './index.js';
import { rock } from './masonry.js';
import { slopes } from './survey.js';
import { summit } from './terrain.js';

const centre=new Vector3(4020,285,-5390);
const radius=640;

// One draw outside the building ring. The ordinary far ground takes a
// neighbourhood minimum over the terrain. That erases this isolated peak.
function silhouette() {
  const sink=new LandmarkSink(),k=new Kit(sink,0);
  k.ao=false;
  const point=(x,z)=>{
    const rim=Math.min(x-3540,4480-x,z+5800,-4980-z);
    const y=summit(x,z,slopes(x,z));
    const woods=y<285 && z> -5500 && (z> -5320 || x<3952 || x>4180);
    const h=woods?5+hash2(x,z)*6:0;
    return [x,212+(Math.min(312,y)+h-212)*MathUtils.smoothstep(rim,0,125),z];
  };
  // Refine the upper slopes, keeping the outer boundary on the same grid.
  function patch(x,z,s) {
    const a=point(x,z),b=point(x+s,z),c=point(x,z+s),d=point(x+s,z+s);
    const cut=a[1]-c[1]>.8*s || b[1]-a[1]>.94*s;
    if(cut) k.set(0x70685a,rock);
    else k.set(a[1]>298||z< -5500?0x647338:0x364c28);
    k.tri(a,b,c,0,1,0);k.tri(c,b,d,0,1,0);
    if(s===10 && a[1]<296 && a[1]>244 && (x<3954||x>4170||z> -5320||x>4036 && z> -5350)) {
      const r=4+hash2(x,z,34)*3.1;
      k.set(hash2(x,z,31)>.5?0x364923:0x435f32);
      const h=a[1]+hash2(x,z,14)*3;
      k.lathe(x+7*hash2(x,z,80)-3,z+6*hash2(x,z,6)-3,
        [[r,h-4],[r*.94,h+.35],[r*.61,h+r*.52],[0,h+r*.64]],6);
    }
  }
  for(let z=-5800;z< -4980;z+=20) for(let x=3540;x<4480;x+=20) {
    if(x>=3840 && x<4220 && z>=-5480 && z< -5260) {
      // A coarse cell remains below the refined edge to close T-junctions.
      for(let i=0;i<2;i++) for(let j=0;j<2;j++) patch(x+10*i,z+10*j,10);
      if(x!==3840 && x!==4200 && z!==-5480 && z!==-5280) continue;
    }
    patch(x,z,20);
  }
  for(const part of castle) part.shellModel.build(new Kit(sink,part.datum));
  const g=sink.geo();
  g.translate(-centre.x,-centre.y,-centre.z);
  const m=new MeshLambertMaterial({vertexColors:true});
  m.customProgramCacheKey=()=>'atc-landmark-kuneticka';
  const mesh=new Mesh(g,m);
  mesh.name='Kunětická hora';
  return mesh;
}

export class HillView {
  bounds=new Sphere();
  visible(world,camera,frustum,sky,climate) {
    const eye=camera.position;
    if(!world?.terrain || !region().czech || Math.abs(eye.x-centre.x)>8520) return null;
    const d=centre.distanceTo(eye);
    const reach=Math.min(sky.edgeFar??Infinity,CHUNK*(world.viewChunks+world.shellChunks));
    const fade=MathUtils.smoothstep(d,.62*reach,.88*reach);
    if(!(fade>0) || d>8520 || climate.fog>=.97) return null;
    // Keep the angular size exact, but place the far silhouette just inside
    // the opaque fog ring so fully fogged trees cannot punch sky-coloured
    // holes in the hillside. Objects in the foreground still occlude it.
    const scale=Math.min(.986,.64*reach/d,camera.far*.976/(d+radius));
    this.bounds.center.lerpVectors(eye,centre,scale);
    this.bounds.radius=radius*scale;
    if(!frustum.intersectsSphere(this.bounds)) return null;
    const m=this.mesh??=silhouette();
    m.position.copy(this.bounds.center);
    m.scale.setScalar(scale);
    m.updateMatrixWorld();
    m.userData.cover=fade;
    m.userData.reach=reach;
    m.userData.mist=Math.max(climate.fog??0,(climate.rain??0)*.82,climate.flakes??0);
    return m;
  }
}
