import { CHUNK } from '../config.js';
import { orthoQuad } from '../ortho.js';

// Only bridge holes inside the current driving window. A null city chunk
// can be waiting for its map tile even after its heights and photo arrived.
// Never publish a temporary floor as a built chunk or collision surface.
export class PendingGround {
  meshes = new Map();
  cells = [];

  update(world,eye) {
    const ortho=world?.mats?.ortho, terrain=world?.terrain;
    const radius=ortho?.plan && world.city?.tileAt && world.built && !world.farChunks
      ? Math.min(4,world.viewChunks) : -1;
    const x=Math.floor((world?.edgeX ?? eye.x)/CHUNK), z=Math.floor((world?.edgeZ ?? eye.z)/CHUNK);
    if (this.x!==x || this.z!==z || this.radius!==radius || this.ortho!==ortho) {
      this.cells=[];
      for (let j=z-radius;j<=z+radius;j++) for (let i=x-radius;i<=x+radius;i++) {
        const tx=Math.floor(i*CHUNK/terrain.tile), tz=Math.floor(j*CHUNK/terrain.tile);
        if (world.city.tileAt(tx,tz)) this.cells.push({i,j,key:i+','+j,d:(i-x)**2+(j-z)**2});
      }
      this.cells.sort((a,b)=>a.d-b.d);
      const keep=new Set(this.cells.map(c=>c.key));
      for (const key of this.meshes.keys()) if (this.ortho!==ortho || !keep.has(key)) this.drop(key);
      this.x=x; this.z=z; this.radius=radius; this.ortho=ortho;
    }
    let budget=2;
    for (const {key,i,j} of this.cells) {
      const mesh=this.meshes.get(key);
      if (world.built.get(key)) {
        if (mesh) this.drop(key);
        continue;
      }
      if (!budget || (mesh && mesh.userData.loads===terrain._loads)) continue;
      // Reuse the normal supertile and its upload budget. At this stage
      // there are no road cuttings, so the 20 m height lattice suffices.
      const plan=ortho.plan(i,j);
      if (!plan) continue;
      const quad=orthoQuad(i,j,plan,terrain,plan.mat,6);
      quad.passageCut=world.stationPassages?.cutAt(i,j,CHUNK);
      quad.userData.loads=terrain._loads;
      quad.updateMatrixWorld();
      if (mesh) this.drop(key);
      this.meshes.set(key,quad);
      budget--;
    }
  }

  drop(key) {
    this.meshes.get(key).geometry.dispose();
    this.meshes.delete(key);
  }
}
