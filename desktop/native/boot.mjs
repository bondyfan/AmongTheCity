import {register} from 'node:module';
import {installHost} from './host.mjs';
import {station} from './scene.mjs';

export function registerGPU(binding){
  if(process.versions.chrome||process.versions.electron)throw Error('Requires native Node.js');
  Object.assign(globalThis,binding.globals);
}
export async function boot(selected,display,testing){
  Object.defineProperty(navigator,'gpu',{configurable:true,value:selected.api});
  register(new URL('./modules.mjs',import.meta.url));
  let context;
  try{
    // Missing audio libraries or an unavailable output must not block WebGPU.
    const {AudioContext}=await import('node-web-audio-api');
    context=new AudioContext(testing?{sinkId:{type:'none'}}:{});
  }catch(error){console.warn('Audio unavailable',error.message);}
  const host=installHost(display,1280,720);
  if(context)window.AudioContext=class { constructor(){return context;} };
  station();
  const {bindNativeDisplay}=await import('../../js/render-host.js');
  const canvas=document.createElement('canvas');
  bindNativeDisplay(canvas);
  const {getSettings,initSettings}=await import('../../js/settings.js');
  const {arrivalChoice}=await import('../../js/regionboot.js');
  const {loading}=await import('../../js/loading/screen.js');
  const {overrideTod}=await import('../../js/worldclock.js');
  const choice=arrivalChoice();
  if(!choice?.freeroam)throw Error('Missing free play');
  loading.enter(choice);
  const {startGame}=await import('../../js/main.js');
  // The web character picker normally loads this catalogue before entry.
  // Read the bundled files before native graphics starts preparing the city.
  const {loadPeople,peopleStats}=await import('../../js/characters/peopleload.js');
  await loadPeople();
  const people=peopleStats();
  console.log('Local characters',people.avatars,people.total,people.state);
  if(people.state!=='ready'||people.avatars!==people.total||people.failed.length)
    throw Error('Neúplná data postav. Zkontroluj soubory hry.');
  let graphics;
  await startGame(choice,()=>{},(apply,propose,api)=>{
    graphics=api;
    initSettings(apply,propose);
    api.onStatus=()=>{};
    api.onFailure=error=>{throw error;};
    return api.select(getSettings().graphicsApi);
  });
  const a=window.__atc;
  if(a.game.mode!=='play'||getSettings().preset!=='high'||getSettings().graphicsApi!=='webgpu'||
    graphics.backend?.device!==selected.device)throw Error('Expected native WebGPU');
  overrideTod(.53);
  const audio=await import('../../js/audio.js');
  if(context)audio.initAudio();
  console.log('Game ready',graphics.backend.label,a.settings.preset,context?.state??'silent');
  return {a,canvas,host,graphics,audio,context,
    frame(){
      const serial=display.serial;
      host.frame();
      if(host.errors.length)throw host.errors[0];
      if(serial===display.serial)return false;
      if(a.graphicsApi!=='webgpu'||graphics.backend?.device!==selected.device)throw Error('Lost WebGPU');
      return true;
    },
    close(){
      graphics.release();
      host.close();
      context?.close().catch(()=>{});
      delete navigator.gpu;
    },
  };
}
