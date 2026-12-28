import {loadImage} from '@napi-rs/canvas';
import {assetBytes} from './assets.mjs';

export async function loadingArt(hud){
  const first=await loadImage(await assetBytes('/assets/loading/pardubice.webp'));
  const art=[first];
  const {g,display}=hud;
  const start=performance.now();
  let next=0;
  let previous='';
  return async(message,percent='')=>{
    const now=performance.now();
    if(now<next&&message===previous)return;
    next=now+95;
    previous=message;
    const pos=(now-start)/8200;
    const phase=pos%1;
    const zoom=1+.042*phase;
    const i=Math.floor(pos)%art.length;
    g.drawImage(art[i],640*(1-zoom),360*(1-zoom),1280*zoom,720*zoom);
    if(art.length===1&&pos>.1){
      art.push(first);
      loadImage(await assetBytes('/assets/loading/courier.webp')).then(x=>art[1]=x);
    }
    if(phase>.9&&art.length>1){
      g.globalAlpha=(phase-.9)*10;
      g.drawImage(art[(i+1)%art.length],0,0,1280,720);
      g.globalAlpha=1;
    }
    const shade=g.createLinearGradient(0,320,0,720);
    shade.addColorStop(0,'#080e1900');shade.addColorStop(1,'#080e19');
    g.fillStyle=shade;g.fillRect(0,320,1280,400);
    hud.text('AMONG THE CITY',57,566,58,'#fff9f1',900);
    hud.text(message,61,622,21,'#ffecdb',650,930);
    const n=parseInt(percent,10);
    if(Number.isFinite(n))hud.text(n+' %',1150,622,21,'#ffa45e',800,86);
    hud.box(61,646,1158,5,'#ffffff3b',2);
    const size=Number.isFinite(n)?Math.min(1158,11.58*n):186;
    hud.box(61+(Number.isFinite(n)?0:486*(1-Math.cos(now/700))),646,size,5,'#ff984e',2);
    display.updateHud(g,true);
    await display.present(true);
  };
}
