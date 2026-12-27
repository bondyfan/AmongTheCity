// Browser-side test instrumentation. Only the opaque world's multisample
// pass writes the timestamps. Read back after submission, without a GPU wait.
export function measureWorldPass(){
  const request=GPUAdapter.prototype.requestDevice;
  GPUAdapter.prototype.requestDevice=function(opts={}){
    if(!this.features.has('timestamp-query'))return request.call(this,opts);
    const features=new Set(opts.requiredFeatures);
    features.add('timestamp-query');
    return request.call(this,{...opts,requiredFeatures:[...features]});
  };
  const make=GPUDevice.prototype.createCommandEncoder;
  GPUDevice.prototype.createCommandEncoder=function(...args){
    const encoder=make.apply(this,args);
    const probe=window.probe;
    if(!probe?.gpu || probe.frame<16 || this!==window.activeDevice || !this.features.has('timestamp-query'))return encoder;
    const values=probe.gpu;
    const begin=encoder.beginRenderPass.bind(encoder);
    encoder.beginRenderPass=desc=>{
      if(!desc.colorAttachments?.[0]?.resolveTarget || desc.depthStencilAttachment?.depthClearValue!==0 ||
        desc.timestampWrites)return begin(desc);
      const querySet=this.createQuerySet({type:'timestamp',count:2});
      const timestampWrites={querySet,beginningOfPassWriteIndex:0,endOfPassWriteIndex:1};
      const pass=begin({...desc,timestampWrites});
      const finish=encoder.finish.bind(encoder);
      encoder.finish=(...params)=>{
        const resolve=this.createBuffer({size:16,usage:GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC});
        const read=this.createBuffer({size:16,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});
        encoder.resolveQuerySet(querySet,0,2,resolve,0);
        encoder.copyBufferToBuffer(resolve,0,read,0,16);
        const commands=finish(...params);
        queueMicrotask(async()=>{
          try{
            await read.mapAsync(GPUMapMode.READ);
            const [a,b]=new BigUint64Array(read.getMappedRange());
            if(b>a)values.push(Number(b-a)*1e-6);
            read.unmap();
          }finally{read.destroy();resolve.destroy();querySet.destroy();}
        });
        return commands;
      };
      return pass;
    };
    return encoder;
  };
}
