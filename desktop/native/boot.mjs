import {register} from 'node:module';
import {setTimeout as wait} from 'node:timers/promises';
import {installHost,portrait} from './host.mjs';
import {station} from './scene.mjs';
import {persistentStorage} from './storage.mjs';
import {signIn} from './signin.mjs';


export function registerGPU(binding){
  if(process.versions.chrome||process.versions.electron)throw Error('Requires native Node.js');
  Object.assign(globalThis,binding.globals);
}
export async function boot(selected,display,options){
  const {test,win,sdl,hud,cover,quit,stopped}=options;
  const drive=test&&!test.menu;
  Object.defineProperty(navigator,'gpu',{configurable:true,value:selected.api});
  register(new URL('./modules.mjs',import.meta.url));
  const host=installHost(display,1280,720);
  if(drive)station();
  else persistentStorage(window,process.env.ATC_OUTPUT);
  const surface=await import('../../js/render-host.js');
  const canvas=document.createElement('canvas');
  surface.bindNativeDisplay(canvas);
  surface.nativeDisplay.signIn=signIn;
  Object.defineProperties(document,{
    fullscreenEnabled:{value:true},
    fullscreenElement:{get:()=>win.fullscreen?document.documentElement:null},
  });
  document.documentElement.requestFullscreen=async()=>win.setFullscreen(true);
  document.exitFullscreen=async()=>win.setFullscreen(false);
  for(const name of ['enterFullscreen','leaveFullscreen'])win.on(name,()=>document.dispatchEvent(new window.Event('fullscreenchange')));
  const {NativeUI}=await import('./ui.mjs');
  let context;
  try{
    const {AudioContext}=await import('node-web-audio-api');
    context=new AudioContext(test?{sinkId:{type:'none'}}:{});
    window.AudioContext=class {constructor(){return context;}};
  }catch(error){console.warn('Audio unavailable',error.message);}
  const {getSettings,initSettings}=await import('../../js/settings.js');
  const {loading}=await import('../../js/loading/screen.js');
  const {fillCampaigns}=await import('../../js/campaignmenu.js');
  const campaigns=e=>fillCampaigns(e.detail.box,{inGame:false},{});
  window.addEventListener('atc:campaigns',campaigns);
  const audio=await import('../../js/audio.js');
  if(context)audio.initAudio();
  const ui=new NativeUI({win,sdl,hud,info:selected.info,portrait,quit});
  let graphics,runtime;
  const prefs={supported:true,select:()=>{}};
  initSettings((settings,key)=>{
    if(runtime)runtime.apply(settings,key);
    else if(key==='volume')audio.setVolume(settings.volume);
  },(...args)=>runtime?.propose(...args),prefs);
  audio.setVolume(getSettings().volume);
  const check=()=>{if(host.errors.length)throw host.errors[0];};
  async function pump(task,menu=false){
    let done=false,failure,value;
    task.then(result=>{value=result;done=true;},e=>{failure=e;done=true;});
    while(!done){
      if(stopped())return;
      const visible=document.querySelector('#atc-menu:not(.atc-menu-out)');
      if(visible||menu){
        host.frame();check();
        hud.g.clearRect(0,0,1280,720);
        ui.paint({menu:true});
        display.updateHud(hud.g,true);
        await display.present(true);
        if(test?.menu)await test.menu({ui,display,win,sdl,selected,portrait});
      }else{
        const phase=document.querySelector('#enter-label')?.textContent;
        await cover(phase||'Připravuji město',loading.progress());
      }
      await wait(visible?35:18);
    }
    if(failure)throw failure;
    return value;
  }
  let choice;
  if(drive){
    const {arrivalChoice}=await import('../../js/regionboot.js');
    choice=arrivalChoice();
  }else{
    const {restoreAccount}=await import('../../js/account.js');
    const {showMenu}=await import('../../js/menu.js');
    await restoreAccount();
    console.log('Native menu',selected.info.name,Math.round(performance.now()),'ms');
    choice=await pump(showMenu(()=>{}),true);
  }
  if(stopped()||!choice){ui.dispose();host.close();return;}
  window.removeEventListener('atc:campaigns',campaigns);
  ui.menu=false;
  console.log('Starting',choice.mode,choice.world??'',choice.freeLook?.slice(0,26)??'');
  loading.enter(choice);
  await cover('Připravuji svět');
  const {startGame}=await import('../../js/main.js');
  loading.step('code');
  const {loadPeople,peopleStats}=await import('../../js/characters/peopleload.js');
  await pump(loadPeople());
  if(stopped())return;
  const people=peopleStats();
  console.log('Local characters',people.avatars,people.total,people.state);
  if(people.state!=='ready'||people.avatars!==people.total||people.failed.length)
    throw Error('Neúplná data postav. Oprav instalaci hry.');
  loading.step('people');
  await pump(startGame(choice,()=>{},(apply,propose,api)=>{
    runtime={apply,propose}; graphics=api;
    api.onStatus=prefs.onStatus;
    api.onFailure=error=>{throw error;};
    return api.select('webgpu');
  }));
  if(stopped())return;
  const a=window.__atc;
  if(a.game.mode!=='play'||getSettings().graphicsApi!=='webgpu'||
    graphics.backend?.device!==selected.device)throw Error('Expected native WebGPU');
  if(drive)(await import('../../js/worldclock.js')).overrideTod(.53);
  console.log('Game ready',graphics.backend.label,a.settings.preset,context?.state??'silent');
  return {a,canvas,host,graphics,audio,context,ui,choice,
    frame(){
      const serial=display.serial;
      host.frame();check();
      if(serial===display.serial)return false;
      if(a.graphicsApi!=='webgpu'||graphics.backend?.device!==selected.device)throw Error('Lost WebGPU');
      return true;
    },
    close(){
      window.dispatchEvent(new window.Event('pagehide'));
      ui.dispose();graphics.release();host.close();
      context?.close().catch(()=>{});
      delete navigator.gpu;
    },
  };
}
