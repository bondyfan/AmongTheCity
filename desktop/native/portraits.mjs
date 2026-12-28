import {createCanvas,ImageData} from '@napi-rs/canvas';

// A second WebGPU canvas has its own output texture. The WebGPU portrait
// renderer owns its device and can close it without ending the city session.
export function portraitSurface(canvas,copy){
  let device,format,color,serial=0,painted=0,pending,bitmap;
  Object.defineProperties(canvas,{clientWidth:{value:470},clientHeight:{value:540}});
  canvas.setPointerCapture=()=>{};
  canvas.releasePointerCapture=()=>{};
  const ctx={
    configure(config){
      device=config.device;
      format=config.format;
      device.queue.copyExternalImageToTexture=copy(device);
    },
    unconfigure(){color?.destroy();color=null;bitmap=null;},
    getCurrentTexture(){
      const {width:w,height:h}=canvas;
      if(!color||color.width!==w||color.height!==h){
        color?.destroy();
        color=device.createTexture({size:[w,h],format,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC});
      }
      serial++;
      return color;
    },
    async snapshot(){
      if(!color||painted===serial)return bitmap;
      if(pending)return pending;
      const {width:w,height:h}=color,version=serial;
      const stride=Math.ceil(w/64)*256;
      const buffer=device.createBuffer({size:stride*h,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});
      const encoder=device.createCommandEncoder();
      encoder.copyTextureToBuffer({texture:color},{buffer,bytesPerRow:stride},[w,h]);
      device.queue.submit([encoder.finish()]);
      pending=(async()=>{
        try{
          await buffer.mapAsync(GPUMapMode.READ);
          if(!color)return;
          const raw=new Uint8Array(buffer.getMappedRange());
          const bytes=new Uint8ClampedArray(w*h*4);
          const blue=format==='bgra8unorm';
          for(let y=0;y<h;y++)for(let x=0;x<w;x++){
            const p=4*x+stride*y,q=4*(x+y*w),a=raw[p+3];
            if(!a)continue;
            bytes[q]=raw[p+(blue?2:0)]*255/a;
            bytes[q+1]=raw[p+1]*255/a;
            bytes[q+2]=raw[p+(blue?0:2)]*255/a;
            bytes[q+3]=a;
          }
          bitmap??=createCanvas(w,h);
          bitmap.getContext('2d').putImageData(new ImageData(bytes,w,h),0,0);
          painted=version;
          return bitmap;
        }finally{buffer.destroy();pending=null;}
      })();
      return pending;
    },
    image(){
      if(color&&!pending&&painted!==serial)ctx.snapshot().catch(e=>{if(color)console.warn('Portrét',e.message);});
      return bitmap;
    },
  };
  return ctx;
}
