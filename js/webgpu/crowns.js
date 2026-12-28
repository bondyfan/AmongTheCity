import { farTemplate } from '../treeshapes.js';
import { TREE_U } from '../treeshader.js';
import { geometryBuffers } from './geometry.js';
import { bakeCrowns } from './crown-bake.js';

// One atlas per device and tree quality. Both WebGPU hosts render the
// species directly from the shared models before packing the first grove.
export class CrownAtlas {
  constructor(bake=bakeCrowns){ this.bake=bake; }

  update(source,textures,cache) {
    if (!source) return this.dispose();
    if (this.source!==source) {
      const texture=this.bake(source,textures);
      try {
        this.group=textures.group(texture,false);
      } catch(error) {
        texture.destroy();
        throw error;
      }
      this.texture?.destroy();
      this.texture=texture;
      this.source=source;
      TREE_U.uTreeImpCell.version=(TREE_U.uTreeImpCell.version??0)+1;
      if (!this.mesh) {
        this.mesh=farTemplate();
        // Keep the solid proxy's 0,1,2 tags distinct from the atlas template.
        const uv=this.mesh.attributes.uv;
        for (let i=0;i<uv.count;i++) uv.setX(i,uv.getX(i)+3);
      }
    }
    this.buffers=geometryBuffers(textures.device,cache.get(this.mesh),this.mesh);
  }

  dispose() {
    this.texture?.destroy();
    this.texture=this.group=this.source=null;
  }
}
