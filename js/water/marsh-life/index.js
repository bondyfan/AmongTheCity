import { Frustum, Matrix4, Sphere } from 'three';
import { ease } from '../brook.js';
import { activity, survey } from './habitat.js';
import { animalAt, clearance } from './motion.js';
import { AnimalBatch } from './batch.js';

const budgets={low:.32,medium:.48,high:.73,ultra:1};

// Called once per displayed frame after the wetland stream has committed.
// The simulation of fish rises and its audio clock are independent.
export class MarshLife {
  sites=[];
  batches=new Map();
  view=new Frustum();
  projection=new Matrix4();
  bounds=new Sphere();
  time=0;
  swimTime=0;

  update(play,layer,camera,settings,climate,sky,elapsed) {
    const eye=camera?.position;
    const marsh=play.world.mappedWetlands,pond=play.pond.sites?.w;
    if (!eye || (!marsh && !pond) || play.waters.sea || climate.bare ||
        climate.snow>.1 || climate.flakes>.1 || marsh?.winter) {
      if (this.anchor) this.dispose();
      return;
    }

    const dt=Math.min(.1,elapsed),night=sky.nightK;
    this.time+=dt;
    this.swimTime+=dt*(1-.52*night-.19*climate.autumn);
    const preset=settings.preset==='custom'?settings.customBase:settings.preset;
    const quality=budgets[preset]??.48;
    if (this.preset!==preset && this.anchor) this.dispose();
    const moved=!this.anchor || Math.hypot(eye.x-this.anchor.x,eye.z-this.anchor.z)>1.8;
    if (moved || preset!==this.preset || this.pond!==pond || this.marsh!==marsh ||
        this.shown!==layer?.shown || this.time>=this.check) {
      this.anchor={x:eye.x,z:eye.z};
      this.check=this.time+.84;
      this.shown=layer?.shown;
      this.preset=preset;
      this.pond=pond;
      this.marsh=marsh;
      this.sites=survey(play,layer,eye,quality,this.sites);
    }

    for (const batch of this.batches.values()) batch.count=0;
    if (this.sites.length) {
      camera.updateWorldMatrix(true,false);
      this.view.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    }
    const active=activity(climate,night);
    for (const site of this.sites) {
      const {kind,count,q}=site;
      site.age+=dt;
      if (!active[kind] || (site.pond && q.mesh.parent!==play.world.built.get(q.key))) continue;
      this.bounds.center.set(site.x,q.water+(kind==='mosquito'?.4:0),site.z);
      this.bounds.radius=site.r+.12;
      if (!this.view.intersectsSphere(this.bounds)) continue;
      const exposure=ease(site.age/.58)*clearance(play,site);
      if (!exposure) continue;
      const t=kind==='mosquito'?this.time:this.swimTime;
      for (let k=0;k<count;k++) {
        const visibility=exposure*ease(active[kind]*count-k);
        if (!visibility) continue;
        const p=animalAt(site,k,t,marsh);
        if (!p) continue;
        if (!this.batches.has(kind)) this.batches.set(kind,new AnimalBatch(play.scene,kind,quality));
        this.batches.get(kind).add(p,eye,visibility,this.time,sky.sunDir,climate.cloud);
      }
    }
    for (const batch of this.batches.values()) batch.finish(eye);
  }

  dispose() {
    this.anchor=this.shown=this.pond=this.marsh=null;
    this.sites=[];
    for (const batch of this.batches.values()) batch.dispose();
    this.batches.clear();
  }
}
