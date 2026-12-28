import {loadImage} from '@napi-rs/canvas';
import {assetBytes} from './assets.mjs';
import {decodedImage} from './host.mjs';

// SDL uses the same scene nodes, timing and decoded WebPs as the shared loader.
// Width, height, right and bottom correspond to the boxes in css/loading.css.
const bounds={
  platform:[.56,1.04,.02,-.10],
  tramstop:[.64,.81,0,.02],
  forecourt:[.64,.65,.01,.05],
  riverside:[.54,1.01,0,-.05],
};
function paintScene(g,scene,first,elapsed){
  const bg=decodedImage(scene?.querySelector('.loading-backdrop'))??first;
  const front=decodedImage(scene?.querySelector('.loading-subject'));
  const name=scene?.classList[1]?.slice(8);
  const t=(1-Math.cos(Math.PI*Math.min(elapsed/14000,1)))/2;
  const motion=name==='forecourt'?1-t:t;
  const zoom=(1.075-.05*motion)*Math.max(1280/bg.width,720/bg.height);
  const w=bg.width*zoom,h=bg.height*zoom;
  g.drawImage(bg,(1280-w)/2+1280*(.022*motion-.015),(720-h)/2,w,h);
  if(!front||!bounds[name])return;
  const [width,height,right,bottom]=bounds[name];
  const scale=Math.min(1280*width/front.width,720*height/front.height)*(1.015+.05*motion);
  const x=1280*(1-right-width/2+width*(.02-.06*motion));
  const y=720*(1-bottom);
  g.drawImage(front,x-front.width*scale/2,y-front.height*scale,front.width*scale,front.height*scale);
}

export async function loadingArt(hud){
  const first=await loadImage(await assetBytes('/assets/loading/pardubice.webp'));
  const {g,display}=hud;
  const start=performance.now();
  let next=0,previous='',current,prior,since=start;
  return async(message,percent='')=>{
    const now=performance.now();
    if(now<next&&message===previous)return;
    next=now+95;
    previous=message;
    const scene=globalThis.document?.querySelector('.loading-art')?.lastElementChild;
    if(scene&&scene!==current){
      prior=current;
      current=scene;
      since=now;
    }
    const age=now-since;
    if(prior&&age<1000){
      paintScene(g,prior,first,6500+age);
      g.globalAlpha=age/1000;
    }else prior=null;
    paintScene(g,current,first,age);
    g.globalAlpha=1;
    const shade=g.createLinearGradient(0,540,0,720);
    shade.addColorStop(0,'#08101900');shade.addColorStop(.7,'#081019c7');shade.addColorStop(1,'#081019e0');
    g.fillStyle=shade;g.fillRect(0,540,1280,180);
    const place=globalThis.document?.querySelector('.load-place')?.textContent?.trim();
    const y=place?651:682;
    hud.box(51,y-41,37,3,'#ffad67',0);
    hud.text('AMONG THE CITY',51,y,33,'#fffaf3',900);
    if(place)hud.text(place,51,682,16,'#fffaf3',600,550);
    const n=parseInt(percent,10);
    hud.text(message,811,665,17,'#fffaf3',650,338);
    if(Number.isFinite(n))hud.text(n+' %',1171,665,17,'#ffb573',750,58);
    hud.box(811,680,418,4,'#ffffff44',2);
    const x=Number.isFinite(n)?811:811+160*(1-Math.cos((now-start)/635));
    const size=Number.isFinite(n)?Math.min(418,4.18*n):98;
    if(size>0)hud.box(x,680,size,4,'#ff924a',2);
    display.updateHud(g,true);
    await display.present(true);
  };
}
