import { farTemplate } from '../treeshapes.js';
import { geometryBuffers } from './geometry.js';

// The existing tree baker renders coverage, normals and occlusion into a
// WebGL target. A resolution change has the same species and UV layout.
// Keep the published atlas until the replacement is ready. A bare season
// passes null and must drop all summer imagery immediately.
export class CrownAtlas {
  update(renderer, target, textures, cache) {
    if (this.source !== target) {
      if (!target) return this.dispose();
      this.releaseRead();
      this.source=target;
      const gl=this.gl=renderer.getContext();
      if (!gl.fenceSync || gl.isContextLost()) return;
      const previous=renderer.getRenderTarget();
      const pack=gl.PIXEL_PACK_BUFFER;
      this.buffer=gl.createBuffer();
      try {
        renderer.setRenderTarget(target);
        gl.bindBuffer(pack,this.buffer);
        gl.bufferData(pack,target.width*target.height*4,gl.STREAM_READ);
        gl.readPixels(0,0,target.width,target.height,gl.RGBA,gl.UNSIGNED_BYTE,0);
        this.fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
        gl.flush();
      } finally {
        gl.bindBuffer(pack,null);
        renderer.setRenderTarget(previous);
      }
    }
    const {gl,fence}=this;
    if (fence) {
      const status=gl.clientWaitSync(fence,0,0);
      if (status===gl.TIMEOUT_EXPIRED) {
        if (this.group) cache.get(this.mesh);
        return;
      }
      const {width,height}=target;
      const bytes=new Uint8Array(width*height*4);
      try {
        if (status===gl.WAIT_FAILED) return;
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER,this.buffer);
        gl.getBufferSubData(gl.PIXEL_PACK_BUFFER,0,bytes);
      } finally {
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null);
        this.releaseRead();
      }
      // Row zero is the bottom of the GL cell, as are the template UVs.
      const texture=textures.create(width,height);
      textures.device.queue.writeTexture({texture},bytes,{bytesPerRow:width*4},[width,height]);
      textures.mips.generate(texture);
      this.group=textures.group(texture,false);
      this.texture?.destroy();
      this.texture=texture;
      if (!this.mesh) {
        this.mesh=farTemplate();
        // Keep the solid proxy's 0,1,2 tags distinct from the atlas template.
        const uv=this.mesh.attributes.uv;
        for (let i=0;i<uv.count;i++) uv.setX(i,uv.getX(i)+3);
      }
    }
    if (this.group) this.buffers=geometryBuffers(textures.device,cache.get(this.mesh),this.mesh);
  }

  releaseRead() {
    if (this.fence) this.gl.deleteSync(this.fence);
    if (this.buffer) this.gl.deleteBuffer(this.buffer);
    this.fence=this.buffer=null;
  }

  dispose() {
    this.releaseRead();
    this.texture?.destroy();
    this.texture=this.group=this.source=null;
  }
}
