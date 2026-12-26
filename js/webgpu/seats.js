import { seatImages, ROWS, TILE_H } from '../characters/seatrows.js';
import { StreetCrew } from '../driver-pose/crew.js';

// The portraits are baked by the existing character renderer. Read at most
// one changed row at a time through a WebGL2 pixel buffer. Never wait for it
// in the driving loop. A row is published only once its new occupant is ready.
export class SeatImages {
  crew = new StreetCrew();
  seen=new Uint32Array(ROWS);
  requested=0;

  row(id) {
    if (!(id>=0 && id<ROWS)) return -1;
    this.requested|=1<<id;
    const generation=seatImages.revisions[id];
    return generation && this.seen[id]===generation ? id : -2;
  }

  update(renderer, textures) {
    const {target,revisions}=seatImages;
    if (!target || (!this.requested && !this.fence)) return;
    const gl=this.gl??=renderer.getContext();
    if (!gl.fenceSync || gl.isContextLost()) return;
    const width=target.width, bytesPerRow=width*4;
    if (!this.texture) {
      this.texture=textures.create(width,target.height,false,1,false);
      this.bytes=new Uint8Array(bytesPerRow*TILE_H);
      this.buffer=gl.createBuffer();
    }
    const pack=gl.PIXEL_PACK_BUFFER;
    if (this.fence) {
      const status=gl.clientWaitSync(this.fence,0,0);
      if (status===gl.TIMEOUT_EXPIRED) return;
      gl.deleteSync(this.fence);
      this.fence=null;
      if (status!==gl.WAIT_FAILED && revisions[this.id]===this.revision) {
        gl.bindBuffer(pack,this.buffer);
        gl.getBufferSubData(pack,0,this.bytes);
        gl.bindBuffer(pack,null);
        textures.device.queue.writeTexture({texture:this.texture,origin:[0,this.id*TILE_H]},
          this.bytes,{bytesPerRow},[width,TILE_H]);
        this.seen[this.id]=this.revision;
      }
    }
    let mask=this.requested;
    this.requested=0;
    while (mask) {
      // High rows are the named characters and the current player.
      const id=31-Math.clz32(mask);
      mask&=~(1<<id);
      if (this.seen[id]===revisions[id]) continue;
      const prev=renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(target);
        gl.bindBuffer(pack,this.buffer);
        gl.bufferData(pack,this.bytes.length,gl.STREAM_READ);
        gl.readPixels(0,id*TILE_H,width,TILE_H,gl.RGBA,gl.UNSIGNED_BYTE,0);
        this.fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
        this.id=id;
        this.revision=revisions[id];
        gl.flush();
      } finally {
        gl.bindBuffer(pack,null);
        renderer.setRenderTarget(prev);
      }
      break;
    }
  }

  dispose() {
    this.crew.dispose();
    if (this.fence) this.gl.deleteSync(this.fence);
    if (this.buffer) this.gl.deleteBuffer(this.buffer);
    this.texture?.destroy();
  }
}
