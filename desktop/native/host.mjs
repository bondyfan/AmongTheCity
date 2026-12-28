import {readFileSync} from 'node:fs';

import {createCanvas,ImageData,Path2D,loadImage} from '@napi-rs/canvas';
import {JSDOM} from 'jsdom';

import {portraitSurface} from './portraits.mjs';
import {assetBytes} from './assets.mjs';
import {nativeAccount} from './signin.mjs';
import {SERVER_URL} from '../../server-config.js';

const root=new URL('../../',import.meta.url);
const origin='https://game.local/';
const network=globalThis.fetch;
const RequestBase=globalThis.Request;
const backing=new WeakMap();
const unwrap=source=>backing.get(source)??source;
// Reuse the web loader's already decoded layers when SDL paints a scene.
export const decodedImage=element=>backing.get(element);
export const photos={requested:0,loaded:0,failed:0};

export function pixels(source,w,h){
  const image=unwrap(source);
  if(image.getContext)return image.getContext('2d').getImageData(0,0,w,h).data;
  const g=createCanvas(w,h).getContext('2d');
  g.drawImage(image,0,0);
  return g.getImageData(0,0,w,h).data;
}

const surfaces=new WeakMap();
export const portrait=canvas=>surfaces.get(canvas)?.image();

async function assets(input,init){
  const url=new URL(input.url??input,origin);
  const local=new URL('js/',root);
  if(url.href.startsWith(local.href)&&/\.(?:mp3|wav|ogg|webp|jpg|bin|png|json|glb)$/.test(url.pathname)){
    try{return new Response(await (await import('node:fs/promises')).readFile(url));}
    catch{return new Response(null,{status:404});}
  }
  if(url.href===SERVER_URL+'/health')return network(url,{signal:init?.signal,redirect:'error'});
  if(url.origin+'/'===origin && url.pathname.startsWith('/account/')) return nativeAccount(url.pathname,init);
  if(url.protocol==='blob:'||url.protocol==='data:')return network(url);
  if(url.origin+'/'!==origin || !/^\/(assets|data)\/[a-zA-Z0-9._/-]+$/.test(url.pathname))
    return new Response(null,{status:404});
  try{
    const bytes=await assetBytes(url.pathname,init?.signal);
    return new Response(bytes,{headers:{'Content-Length':String(bytes.length)}});
  }catch(e){
    if(e.code!=='ENOENT')throw e;
    console.warn('Missing',url.pathname);
    return new Response(null,{status:404});
  }
}

async function imageResource(src){
  const url=new URL(src,origin);
  if(url.origin==='https://ags.cuzk.gov.cz' && url.pathname==='/arcgis1/services/ORTOFOTO/MapServer/WMSServer'){
    photos.requested++;
    try{
      const res=await network(url,{redirect:'error',signal:AbortSignal.timeout(20000)});
      if(!res.ok)throw Error('HTTP '+res.status);
      const img=await loadImage(Buffer.from(await res.arrayBuffer()));
      photos.loaded++;
      return img;
    } catch(e){
      if(!photos.failed++)console.warn('Ortho',e.message,e.cause?.message);
      throw e;
    }
  }
  const res=await assets(url.href);
  if(!res.ok)throw Error('No image');
  return loadImage(Buffer.from(await res.arrayBuffer()));
}

function installImages(w){
  const proto=w.HTMLImageElement.prototype;
  const jobs=new WeakMap();
  Object.defineProperties(proto,{
    src:{get(){return this.getAttribute('src')??'';},set(src){
      this.setAttribute('src',src);
      const job=imageResource(src);
      jobs.set(this,job);
      job.then(img=>{
        if(jobs.get(this)!==job)return;
        backing.set(this,img);
        this.width=img.width;
        this.height=img.height;
        this.dispatchEvent(new w.Event('load'));
      },error=>{
        if(jobs.get(this)!==job)return;
        if(String(src).includes('assets/people/'))console.warn('Character image',src,error.message);
        this.dispatchEvent(new w.Event('error'));
      });
    }},
    naturalWidth:{get(){return backing.get(this)?.width??0;}},
    naturalHeight:{get(){return backing.get(this)?.height??0;}},
    complete:{get(){return backing.has(this);}},
    decode:{value(){return jobs.get(this);}},
  });
}

function installCanvas(w,context){
  const proto=w.HTMLCanvasElement.prototype;
  for(const key of ['width','height']){
    const prop=Object.getOwnPropertyDescriptor(proto,key);
    Object.defineProperty(proto,key,{...prop,set(value){
      prop.set.call(this,value);
      if(backing.has(this))backing.get(this)[key]=this[key];
    }});
  }
  proto.getContext=function(type){
    if(type==='webgpu'){
      if(surfaces.has(this))return surfaces.get(this);
      let surface;
      const bridge={
        configure:config=>{
          if(config.device===context.device){
            context.mainCanvas=this;
            surface=context;
          }else surface=portraitSurface(this,device=>({source},dst,[w,h])=>{
            device.queue.writeTexture(dst,pixels(source,w,h),{bytesPerRow:w*4},[w,h]);
          });
          surface.configure(config);
        },
        unconfigure:()=>surface?.unconfigure(),
        getCurrentTexture:()=>surface.getCurrentTexture(),
        snapshot:()=>surface.snapshot(),image:()=>surface?.image?.(),
      };
      surfaces.set(this,bridge);
      return bridge;
    }
    if(type!=='2d')throw Error('Unsupported canvas context '+type);
    if(!backing.has(this)){
      const canvas=createCanvas(this.width,this.height);
      backing.set(this,canvas);
      const g=canvas.getContext('2d');
      for(const method of ['drawImage','createPattern']){
        const original=g[method];
        g[method]=function(source,...args){return original.call(this,unwrap(source),...args);};
      }
    }
    return backing.get(this).getContext('2d');
  };
  proto.toDataURL=function(...args){
    if(surfaces.has(this))return surfaces.get(this).snapshot().then(img=>img?.toDataURL()??'');
    return this.getContext('2d').canvas.toDataURL(...args);};
}

export function installHost(context,width,height){
  const {window:w}=new JSDOM(readFileSync(new URL('index.html',root),'utf8'),{url:origin,pretendToBeVisual:true});
  const errors=[];
  w.addEventListener('error',event=>errors.push(event.error??event.message));
  // Some game features use a Node abort signal for both an asset request
  // and a DOM listener. Bridge the two realms without replacing fetch signals.
  const listen=w.EventTarget.prototype.addEventListener;
  w.EventTarget.prototype.addEventListener=function(type,fn,opts){
    if(opts?.signal && !(opts.signal instanceof w.AbortSignal)){
      if(opts.signal.aborted)return;
      const controller=new w.AbortController();
      opts.signal.addEventListener('abort',()=>controller.abort(),{once:true});
      opts={...opts,signal:controller.signal};
    }
    return listen.call(this,type,fn,opts);
  };
  installCanvas(w,context);
  installImages(w);
  Object.assign(w,{innerWidth:width,innerHeight:height,ImageData,Path2D,fetch:assets,
    matchMedia:()=>({matches:false,addEventListener(){},removeEventListener(){}})});
  w.HTMLMediaElement.prototype.play=async()=>{};
  w.HTMLMediaElement.prototype.pause=w.HTMLMediaElement.prototype.load=()=>{};
  class Request extends RequestBase{
    constructor(url,options){super(typeof url==='string'?new URL(url,origin):url,options);}
  }
  Object.assign(globalThis,{window:w,self:w,Request});
  Object.defineProperty(globalThis,'__atc',{get:()=>w.__atc,configurable:true});
  for(const key of ['fetch','innerWidth','innerHeight','devicePixelRatio','document','location','history','screen',
    'localStorage','sessionStorage','getComputedStyle','matchMedia','Image','ImageData','Path2D','Audio',
    'HTMLImageElement','HTMLCanvasElement','HTMLVideoElement','HTMLElement','Element','Node','CustomEvent',
    'ProgressEvent','Option','DOMParser','FormData','File','FileReader','HTMLInputElement','HTMLSelectElement','MutationObserver','addEventListener','removeEventListener','dispatchEvent']){
    const value=typeof w[key]==='function' && /^[a-z]/.test(key)?w[key].bind(w):w[key];
    Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
  }
  globalThis.ResizeObserver=class {observe(){} unobserve(){} disconnect(){}};
  w.HTMLElement.prototype.scrollIntoView??=()=>{};
  w.HTMLElement.prototype.setPointerCapture??=()=>{};
  w.HTMLElement.prototype.releasePointerCapture??=()=>{};
  const callbacks=new Map();
  let next=0;
  w.requestAnimationFrame=globalThis.requestAnimationFrame=fn=>{callbacks.set(++next,fn);return next;};
  w.cancelAnimationFrame=globalThis.cancelAnimationFrame=id=>callbacks.delete(id);
  return {
    errors,
    frame(){
      const now=performance.now();
      for(const [id,fn] of [...callbacks])if(callbacks.delete(id))fn(now);
    },
    close(){w.close();},
  };
}
