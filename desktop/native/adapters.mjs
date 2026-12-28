// Dawn's named D3D12 request selects the device. AdapterInfo.description
// on Windows is a driver version, so keep the selected DXGI name as well.
export function listNames(message,backend){
  const names=[];
  for(const [,api,name] of message.matchAll(/backend: '([^']+)', name: '([^'\r\n]+)'/g)){
    if(api===backend && !names.includes(name))names.push(name);
  }
  return names;
}
const software=/basic[- ]render|warp\b|swiftshader|llvmpipe/i;
export function candidates(names,warp){
  if(warp)return names.filter(n=>software.test(n));
  const score=n=>/\bRTX\b/i.test(n)?0:/NVIDIA|Radeon (RX|Pro)|Intel.*Arc\b/i.test(n)?1:2;
  return names.filter(n=>!software.test(n)).sort((a,b)=>score(a)-score(b));
}
export function identify(name,info,warp){
  const {vendor,architecture,device,description,isFallbackAdapter}=info;
  const soft=isFallbackAdapter || software.test([device,architecture,description].join(' '));
  if(warp ? (!soft||vendor!=='microsoft') : soft)throw Error('Neočekávaný softwarový adaptér');
  if(/\bRTX\b/i.test(name)&&!/^nvidia$/i.test(vendor))throw Error('Ovladač nepotvrdil NVIDIA');
  return {name,vendor,device,architecture,description,software:!!soft};
}

export async function selectGPU(binding,warp=false){
  const backend=process.platform==='win32'?'d3d12':'metal';
  const options={powerPreference:'high-performance'};
  const probe=binding.create(['backend='+backend,'adapter=__ATC_ENUMERATE__']);
  let names=[];
  try{await probe.requestAdapter(options);}
  catch(error){names=listNames(error.message,backend);}
  console.log('Dawn adapters',backend,names);
  const ordered=candidates(names,warp);
  // A named request can resolve to null if a GPU disappears. Once an RTX
  // has been reported, try only RTX devices so the test stays unambiguous.
  const rtx=ordered.filter(n=>/\bRTX\b/i.test(n));
  const choices=rtx.length?rtx:ordered;
  let reason;
  for(const name of choices){
    try{
      const gpu=binding.create(['backend='+backend,'adapter='+name,'verbose=1']);
      const adapter=await gpu.requestAdapter(options);
      if(!adapter)throw Error('Ovladač nevrátil vybraný adaptér');
      const info={backend,...identify(name,adapter.info,warp)};
      const device=await adapter.requestDevice();
      console.log('Selected',JSON.stringify(info));
      // The game owns one device throughout its session. Give openRenderer
      // that same device so the name, HUD and timestamps all belong to it.
      const api={
        getPreferredCanvasFormat:()=>gpu.getPreferredCanvasFormat(),
        requestAdapter:async opts=>{
          if(!opts){
            const portrait=await gpu.requestAdapter(options);
            if(!portrait||portrait.info.vendor!==info.vendor)throw Error('Portrét vyžaduje stejnou grafiku');
            return portrait;
          }
          if(opts.powerPreference!=='high-performance')throw Error('GPU preference changed');
          return {info:{description:name},requestDevice:async()=>device};
        },
      };
      return {gpu,adapter,device,info,api};
    }catch(error){
      console.warn('Device unavailable',name,error.message);
      reason=error;
    }
  }
  throw Error('Nelze spustit '+backend+' na '+(choices.join(', ')||'hardwarové grafice')+'. Zkontroluj ovladače. '+(reason?.message??''));
}
