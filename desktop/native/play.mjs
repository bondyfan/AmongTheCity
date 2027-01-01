import * as gpu from 'webgpu';
import sdl from '@kmamal/sdl';
import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {setTimeout as wait,setImmediate as turn} from 'node:timers/promises';
import {boot,registerGPU} from './boot.mjs';
import {selectGPU} from './adapters.mjs';
import {Display} from './display.mjs';
import {loadingArt} from './loading.mjs';
import {Hud} from './hud.mjs';
import {Meter} from './benchmark.mjs';
import {controls} from './controls.mjs';

export async function play(test){
  if(process.platform==='darwin'&&!process.env.ATC_HEAVY_SLOT)throw Error('Requires atc-heavy');
  registerGPU(gpu);
  const selected=await selectGPU(gpu,!!test?.warp);
  const {device,info}=selected;
  const work=sdl.video.displays[0]?.usable;
  const scale=test||!work?1:Math.min(1,(work.width-30)/1280,(work.height-64)/720);
  const win=sdl.video.createWindow({title:'Among The City  |  '+info.name,
    width:Math.max(480,Math.floor(scale*1280)),height:Math.max(270,Math.floor(scale*720)),resizable:true,accelerated:false,vsync:0,visible:!test||!!test.menu&&process.platform==='win32'});
  let quit=false,game,fatal;
  win.on('beforeClose',e=>{e.prevent();quit=true;});
  win.on('error',error=>{fatal=error;});
  try{
    const display=new Display(win,selected);
    const hud=new Hud(display,info);
    console.log('Native API verified',info.backend,device.label||info.name);
    const cover=await loadingArt(hud);
    await cover('Spouštím hru');
    console.log('First screen',Math.round(performance.now()),'ms');
    if(process.env.ATC_READY)writeFileSync(process.env.ATC_READY,'ready');
    await turn();
    game=await boot(selected,display,{test,win,sdl,hud,cover,quit:()=>{quit=true;},stopped:()=>{
      if(fatal)throw fatal;
      return quit;
    }});
    if(!game)return;
    const {a,canvas,audio,context,ui}=game;
    const state={paused:false,help:false,message:'',muted:!context};
    const meter=new Meter();
    let nextHud=0,clearAt=0,ready=false,report='',painted=false;
    const notice=(message,time=4500)=>{
      state.message=message;clearAt=performance.now()+time;nextHud=0;
    };
    function pause(value){
      if(value===state.paused)return;
      state.paused=value;
      state.help=false;
      release();
      if(meter.left)notice('Měření přerušeno. Spusť ho znovu pomocí F8.');
      meter.reset();
      audio.setVolume(value||state.muted?0:a.settings.volume);
      nextHud=0;
    }
    const active=()=>ready&&!state.paused&&!state.help&&!ui.open;
    const release=controls(win,sdl,canvas,code=>{
      if(!ready)return;
      if((code==='F1'&&!state.paused)||(code==='Escape'&&state.help)){
        release();
        state.help=!state.help;
      }else if(code==='Escape'||code==='Enter'&&state.paused)pause(!state.paused);
      if(code==='F11')win.setFullscreen(!win.fullscreen);
      if(code==='F10'){
        if(!context)return notice('Zvukové zařízení není dostupné');
        state.muted=!state.muted;
        audio.setVolume(state.muted||state.paused?0:a.settings.volume);
        notice(state.muted?'Zvuk vypnutý':'Zvuk zapnutý');
      }
      if(code==='F8'&&active()){
        meter.begin();state.help=false;state.message='';report='';
      }
      if(code==='F9'){
        if(report){sdl.clipboard.setText(report);notice('Výsledek zkopírován');}
        else notice('Nejdřív spusť měření pomocí F8');
      }
      if(code==='F6'&&!state.paused){
        if(meter.left)return notice('Rozlišení lze změnit po měření');
        const w=window.innerWidth===1280?1920:1280,h=w*9/16;
        window.innerWidth=globalThis.innerWidth=w;
        window.innerHeight=globalThis.innerHeight=h;
        window.dispatchEvent(new window.Event('resize'));

        meter.reset();
      }
      nextHud=0;
    },active,()=>state.paused||state.help,ui);
    win.on('blur',()=>{if(!test&&ready&&!ui.open&&game.choice.mode!=='server')pause(true);});
    if(test?.run){
      await test.run({win,sdl,game,display,hud,state,meter,selected,activate:()=>{ready=true;}});
      // A test drive starts the same 30-second meter as F8. Continue in
      // the normal frame loop until the report has been written.
      if(meter.left!==30||!ready)throw Error('Missing native play test');
    }else await cover('Připravuji první snímek a stíny…', '99');
    await turn();
    while(!quit){
      if(fatal)throw fatal;
      const now=performance.now();
      if(win.minimized||!win.pixelWidth||!win.pixelHeight){await wait(100);continue;}
      if(state.paused&&painted&&now<nextHud){await wait(30);continue;}
      if(!state.paused&&!game.frame()){await wait(1);continue;}
      if(!ready){
        if(document.getElementById('enter-overlay')){await cover('Vykresluji první snímek','99');await wait(5);continue;}
        ready=true;
        console.log('Native API verified',a.graphicsApi,display.mode,display.scene.width,display.scene.height);
        if(test?.entered){await test.entered({game,display,hud,state,meter,selected});break;}
        notice('E   Nastoupit   ·   F   Světla   ·   Podrž F při stání   Motor   ·   F1   Ovládání',8000);
      }
      if(now>=nextHud){
        if(now>clearAt)state.message='';
        hud.paint(a,state,meter,false);
        ui.paint({menu:false,game:a,suspended:state.paused||state.help});
        display.updateHud(hud.g,true);
        nextHud=now+(state.paused?500:ui.open?40:100);
      }
      const shown=await display.present(false,state.paused);
      painted=true;
      if(shown&&!state.paused){
        const result=meter.present(performance.now());
        if(result){
          report=['Among The City',info.name,'WebGPU '+info.backend.toUpperCase(),
            display.scene.width+'x'+display.scene.height,a.settings.preset,display.mode,
            result.seconds+' s',result.fps+' FPS','1% low '+result.low+' FPS'].join(' | ');
          console.log(report);
          try{writeFileSync(resolve(process.env.ATC_OUTPUT||'.','FPS.txt'),report+'\r\n');}
          catch(error){if(test)throw error;console.warn('FPS.txt',error.message);}
          if(test)quit=true;
          notice(result.fps+' FPS    ·    1% low '+result.low+'    ·    F9   Kopírovat',30000);
        }
      }
      await turn();
    }
    await display.drain();
  }finally{
    game?.close();
    if(!game)device.destroy();
    if(!win.destroyed)win.destroy();
  }
}
