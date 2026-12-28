import {play} from './play.mjs';
process.on('uncaughtException',e=>{ console.error(e);process.exit(1); });
try{
  if(process.argv[2]==='--check'){
    const {check}=await import('../../tests/native-webgpu/check.mjs');
    await play({warp:process.argv.includes('--warp'),run:check});
  }else if(process.argv[2]==='--check-menu'){
    const {menu,entered}=await import('../../tests/native-webgpu/menu.mjs');
    await play({warp:process.argv.includes('--warp'),menu,entered});
  }else await play();
  process.exit(0);
}catch(error){ console.error(error);process.exit(1); }
