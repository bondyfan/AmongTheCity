import { regionId } from './regions.js';
import { streetQuality } from './street-quality.js';

// Own only the visible neighbourhood. Unlike the two surveyed streets
// this controller runs in every region, in that region's coordinate frame.
export class WorldUltra {
  constructor(miru,brozanska,load=()=>import('./world-ultra/layers.js')) {
    this.miru=miru;
    this.brozanska=brozanska;
    this.load=load;
  }

  update(frame) {
    const {world,scene,camera,settings}=frame;
    const c=camera.position, region=regionId();
    if (this.layer && (world!==this.layer.world || scene!==this.layer.scene || region!==this.region)) this.dispose();
    const h=c.y-world.terrain.heightAt(c.x,c.z);
    if (!streetQuality(settings) || !Number.isFinite(h) || h>(this.layer?74:61) || h< -6) {
      this.dispose();
      return;
    }
    if (!this.pending) {
      this.pending=this.load().then(module=>{ this.create=module.create; })
        .catch(error=>console.error('World Ultra import',error));
    }
    if (!this.create || this.failed) return;
    try {
      this.region=region;
      this.layer ??= this.create(frame,region);
      const owns=local=>region==='cz' && (!!local.slots || local.weightAt(c)>=.04);
      const weight=Math.max(0,Math.min(1,(61-h)/27));
      this.layer.update({...frame,weight},owns(this.brozanska),owns(this.miru));
    } catch (error) {
      this.dispose();
      this.failed=true;
      console.error('World Ultra',error);
    }
  }

  dispose() {
    this.failed=false;
    this.layer?.dispose();
    this.layer=null;
  }
}
