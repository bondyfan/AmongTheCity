import gpu from '@kmamal/gpu';
import sdl from '@kmamal/sdl';
import {selectGPU} from './adapters.mjs';

if(process.platform==='darwin'&&!process.env.ATC_HEAVY_SLOT)throw Error('Requires atc-heavy');
const {device,info}=await selectGPU(gpu,process.argv.includes('--warp'));
const win=sdl.video.createWindow({title:'ATC WebGPU',width:320,height:200,webgpu:true,visible:false});
console.log('Native presentation',info.name,gpu.getWindowCapabilities({window:win,device}));
const surface=gpu.renderGPUDeviceToWindow({device,window:win});
const target=surface.getCurrentTexture();
const cmd=device.createCommandEncoder();
cmd.beginRenderPass({colorAttachments:[{view:target.createView(),loadOp:'clear',clearValue:[0,0,0,1],storeOp:'store'}]}).end();
device.queue.submit([cmd.finish()]);
surface.swap();
await device.queue.onSubmittedWorkDone();
console.log('Presented',surface.getPreferredFormat(),target.width,target.height);
device.destroy();
win.destroy();
process.exit(0);
