// The same DOM controls own web and desktop state. This immediate-mode view
// projects their current values and hit areas into the 1280 × 720 HUD.
import {loadImage} from '@napi-rs/canvas';

export const ink='#0d141e', white='#fffaf3', accent='#ff974e', soft='#b7c5d6', line='#ffffff26';
export const visible=el=>!!el&&!el.hidden&&!el.classList.contains('hidden')&&el.style.display!=='none'&&el.style.visibility!=='hidden';
export const label=el=>el?.textContent?.trim().replace(/\s+/gu,' ').replace('v tomto prohlížeči','na tomto počítači')
  .replace('V tomto prohlížeči','Na tomto počítači')||el?.getAttribute?.('aria-label')||el?.title||'';
export const inside=({x,y,w,h},px,py)=>px>=x&&px<x+w&&py>=y&&py<y+h;
export const clamp=(n,max,min=0)=>Math.max(min,Math.min(max,n));

export class Surface {
  constructor({win,sdl,hud,info,portrait,quit}){
    Object.assign(this,{win,sdl,hud,info,portrait,quit,g:hud.g});
    this.hits=[];
    this.images=new Map();
    this.mx=this.my=-1;
    this.scrollY=0;
    this.scrollMax=0;
  }
  image(source){
    if(!source)return;
    if(!this.images.has(source)){
      if(this.images.size>70)this.images.delete(this.images.keys().next().value);
      this.images.set(source,null);
      const load=source.startsWith('data:image/')?Promise.resolve(Buffer.from(source.slice(source.indexOf(',')+1),'base64')):
        fetch(source).then(res=>res.ok?res.arrayBuffer():null).then(b=>b&&Buffer.from(b));
      const cache=this.images;
      load.then(bytes=>bytes&&loadImage(bytes)).then(image=>{
        if(image&&cache.has(source))cache.set(source,image);
      }).catch(()=>{});
    }
    return this.images.get(source);
  }
  box(x,y,w,h,color,r=8,edge){
    const g=this.g;
    g.beginPath();g.roundRect(x,y,w,h,r);
    if(color){g.fillStyle=color;g.fill();}
    if(edge){g.strokeStyle=edge;g.lineWidth=1;g.stroke();}
  }
  font(size,weight=600){
    this.g.font=weight+' '+size+'px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
  }
  text(s,x,y,size=16,color=white,weight=600,max=1150,align='left'){
    if(!s)return;
    this.font(size,weight);
    const g=this.g;
    g.textBaseline='middle';g.fillStyle=color;g.textAlign=align;
    g.fillText(String(s),x,y,max);
    g.textAlign='left';g.textBaseline='alphabetic';
  }
  lines(s,w,size=15,weight=500){
    this.font(size,weight);
    const rows=[];
    let current='';
    for(const word of String(s).split(/\s+/u)){
      const part=current?current+' '+word:word;
      if(current&&this.g.measureText(part).width>w){rows.push(current);current=word;}
      else current=part;
    }
    if(current)rows.push(current);
    return rows;
  }
  paragraph(s,x,y,w,size=15,color=soft,weight=500){
    for(const row of this.lines(s,w,size,weight)){
      this.text(row,x,y+size*.7,size,color,weight,w);
      y+=size+6;
    }
    return y;
  }
  hit(el,x,y,w,h,action,opt={}){
    const clip=this.clip;
    const top=clip?Math.max(y,clip.y):y;
    const height=clip?Math.min(y+h,clip.y+clip.h)-top:h;
    if(!el||height<=0||el.disabled||el.hidden||w<=0)return false;
    const hit={el,x,y:top,w,h:height,action,...opt};
    this.hits.push(hit);
    return inside(hit,this.mx,this.my)||!!this.keys&&this.keys===el;
  }
  button(el,x,y,w,h=40,{text=label(el),action,active=false,primary=false,size=15,fill,fg}={}){
    if(!el)return;
    const over=this.hit(el,x,y,w,h,action);
    const on=active||el.getAttribute('aria-pressed')==='true'||el.classList.contains('on');
    const danger=el.classList.contains('danger')||text.startsWith('Smazat ');
    const bg=over?(primary?'#ffb177':'#334456'):fill||(primary?accent:on?'#ff994421':'#182330');
    const edge=over?'#ffd4ae':on?'#ff974e99':primary?null:line;
    this.box(x,y,w,h,bg,7,edge);
    const color=el.disabled?'#8a949e':fg||(primary?'#15110e':danger?'#ff917d':on?'#ffb379':white);
    this.text(text,x+w/2,y+h/2,size,color,primary?800:650,w-16,'center');
  }
  buttons(elements,x,y,w,h=37){
    const list=Array.from(elements).filter(visible);
    if(!list.length)return y;
    const width=(w+7)/list.length-7;
    for(const [i,b] of list.entries())this.button(b,x+i*(width+7),y,width,h,{primary:b.classList.contains('primary')});
    return y+h+7;
  }
  area(owner,x,y,w,h,draw){
    if(this.scrollOwner!==owner){
      this.scrollOwner=owner;this.scrollY=0;
    }
    const g=this.g;
    this.clip={x,y,w,h};
    g.save();g.beginPath();g.rect(x-1,y,w+2,h);g.clip();
    const start=y-this.scrollY;
    const end=draw(start);
    g.restore();
    this.viewport=this.clip;
    this.clip=null;
    this.scrollMax=Math.max(0,Math.ceil(end-start+5-h));
    this.scrollY=clamp(this.scrollY,this.scrollMax);
    if(this.scrollMax){
      const size=Math.max(34,h*h/(h+this.scrollMax));
      const offset=this.scrollY/this.scrollMax*(h-size);
      this.box(x+w+8,y,4,h,'#ffffff14',2);
      this.box(x+w+8,y+offset,4,size,'#c7d1dcaa',2);
      this.hit(owner,x+w+3,y,15,h,null,{scrollbar:true,size});
    }
  }
  panel(x,y,w,h,title,sub,close){
    this.card={x,y,w,h};
    this.box(0,0,1280,720,'#030913bc',0);
    this.box(x,y,w,h,ink,15,'#354152');
    this.text(title,x+22,y+30,22,white,800,w-245);
    this.text(sub,x+w-75,y+30,14,soft,600,180,'right');
    this.button(close,x+w-54,y+12,36,36,{text:'×',size:23});
    this.box(x,y+59,w,1,line,0);
  }
}
