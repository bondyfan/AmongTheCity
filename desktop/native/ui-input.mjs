import {clamp,inside} from './ui-canvas.mjs';

const opts={bubbles:true,cancelable:true};
const fire=(el,name)=>el.dispatchEvent(new window.Event(name,opts));
const typing=el=>el?.matches('input:not([type=checkbox],[type=range],[type=radio]),textarea');
function adjust(el,step){
  if(el.tagName==='SELECT'){
    const n=el.options.length;
    if(n){el.selectedIndex=(el.selectedIndex+n+step)%n;fire(el,'change');}
  }else if(el.type==='range'){
    step>0?el.stepUp():el.stepDown();fire(el,'input');fire(el,'change');
  }else return false;
  return true;
}
function edit(el,text){
  if(el.disabled||el.readOnly)return;
  if(el.selectionStart===null){el.value+=text;fire(el,'input');return;}
  const a=el.selectionStart,b=el.selectionEnd;
  if(el.maxLength>0)text=text.slice(0,Math.max(0,el.maxLength-el.value.length+b-a));
  el.setRangeText(text,a,b,'end');
  fire(el,'input');
}
export function attach(ui){
  const {win,sdl}=ui;
  const consumed=new WeakSet(),listeners=[];
  ui.handled=e=>consumed.has(e);
  const on=(name,fn)=>{
    const callback=e=>{if(fn(e))consumed.add(e);};
    listeners.push([name,callback]);win.on(name,callback);
  };
  const zoom=()=>Math.min(win.width/1280,win.height/720);
  const codes=sdl.keyboard.SCANCODE;
  const previous=document.elementFromPoint;
  const captured=new Map();
  let press=null,lock=null,worldPress=false;
  const releaseLock=()=>{
    worldPress=false;
    if(!lock)return;
    lock=null;
    if(!win.destroyed&&win.relativeMouseMode)win.setRelativeMouseMode(false);
    fire(document,'pointerlockchange');
  };
  // The shared renderer requests pointer lock from its first genuine click.
  // No Cursor API is needed in the game and the user can always leave with Esc.
  Object.defineProperty(document,'pointerLockElement',{configurable:true,get:()=>lock});
  document.exitPointerLock=releaseLock;
  window.addEventListener('blur',releaseLock);
  on('blur',releaseLock);
  ui.syncPointer=game=>{
    const canvas=game?.renderer?.domElement;
    if(canvas&&!canvas.requestPointerLock)canvas.requestPointerLock=()=>{
      if(!ui.open&&!ui.suspended&&!win.destroyed&&game?.settings?.mouseLook){
        win.setRelativeMouseMode(true);
        if(win.relativeMouseMode){lock=canvas;fire(document,'pointerlockchange');}
      }
      return Promise.resolve();
    };
    ui.worldCanvas=canvas;
    if(lock&&(ui.open||ui.suspended||!game?.settings?.mouseLook))releaseLock();
  };
  function point(e,mode){
    const touch=mode==='touch';
    ui.mx=((touch?e.x*win.width:e.x)-win.width/2)/zoom()+640;
    ui.my=((touch?e.y*win.height:e.y)-win.height/2)/zoom()+360;
    ui.keys=null;
    return ui.hits.findLast(h=>inside(h,ui.mx,ui.my));
  }
  function pointer(name,target,id){
    const e=new window.MouseEvent(name,{...opts,clientX:ui.mx,clientY:ui.my,button:0,buttons:name==='pointerup'?0:1});
    Object.assign(e,{pointerId:id,pointerType:typeof id==='bigint'?'touch':'mouse',isPrimary:true});
    target.dispatchEvent(e);
  }
  function cancel(){
    if(press?.canvas){
      pointer('pointercancel',press.el,press.id);
      pointer('lostpointercapture',press.el,press.id);
    }
    press=null;worldPress=false;
  }
  const lookup=(x,y)=>ui.hits.findLast(h=>inside(h,x,y))?.el??null;
  document.elementFromPoint=lookup;
  const updateDrag=h=>{
    const {el}=h;
    if(h.scrollbar)ui.scrollY=clamp((ui.my-h.y-h.size/2)*ui.scrollMax/(h.h-h.size),ui.scrollMax);
    if(el.type==='range'&&!el.disabled){
      const base=Number(el.min||0),max=Number(el.max||100),step=Number(el.step)||1;
      el.value=String(base+step*Math.round(clamp((ui.mx-h.x)/h.w,1)*(max-base)/step));
      fire(el,'input');
    }
  };
  function invoke(hit){
    const {el,action}=hit;
    if(!el.isConnected||el.disabled)return;
    if(el.matches('input,button,select,textarea'))el.focus();
    if(action)action();
    else if(el.tagName==='SELECT')adjust(el,1);
    else el.click();
  }
  function mouse(type,e,touch){
    if(!touch&&e.touch)return ui.open;
    if(ui.suspended||lock)return false;
    const modal=ui.modal();
    if(!touch&&type!=='move'&&e.button!==1)return !!modal;
    const id=touch?e.fingerId:e.pen?'pen':1;
    const hit=point(e,touch?'touch':'mouse');
    const before=!!modal||ui.menu;
    if(type==='down'){
      if(press)cancel();
      worldPress=!touch&&!before&&!hit&&!!ui.worldCanvas;
      if(hit||before)press={...hit,id,x0:ui.mx,y0:ui.my,modal,
        outside:!!modal&&!!ui.card&&!inside(ui.card,ui.mx,ui.my)&&inside({x:0,y:0,w:1280,h:720},ui.mx,ui.my)};
      if(hit?.canvas)pointer('pointerdown',hit.el,id);
      if(hit)updateDrag(hit);
      return before||!!hit;
    }
    if(type==='up'&&worldPress&&!touch){
      worldPress=false;
      if(!before&&!hit)ui.worldCanvas?.click();
    }
    if(!press||press.id!==id){
      if(type==='move'&&hit?.map)pointer('pointermove',hit.el,id);
      return before;
    }
    const p=press;
    if(type==='move'){
      if(p.canvas)pointer('pointermove',p.el,id);
      if(p.el)updateDrag(p);
      if(Math.hypot(p.x0-ui.mx,p.y0-ui.my)>7)p.moved=true;
      return true;
    }
    press=null;
    if(p.canvas){
      pointer('pointerup',p.el,id);
      pointer('lostpointercapture',p.el,id);
    }else if(p.el?.type==='range'){
      updateDrag(p);fire(p.el,'change');
    }else if(!p.moved&&!p.scrollbar&&modal===p.modal){
      if(p.el&&hit?.el===p.el&&p.x===hit.x)invoke(hit);
      else if(p.outside&&ui.card&&!inside(ui.card,ui.mx,ui.my)&&inside({x:0,y:0,w:1280,h:720},ui.mx,ui.my)
        &&Math.hypot(p.x0-ui.mx,p.y0-ui.my)<7)ui.escape();
    }
    return true;
  }
  for(const [suffix,action] of [['Down','down'],['Up','up'],['Move','move']]){
    on(suffix==='Move'?'mouseMove':'mouseButton'+suffix,e=>mouse(action,e,false));
    on('finger'+suffix,e=>!e.mouse&&mouse(action,e,true));
  }
  for(const name of ['blur','leave','resize','fingerCancel'])on(name,cancel);
  on('mouseWheel',e=>{
    if(!ui.open)return;
    const hit=point(e);
    const delta=e.dy*(e.flipped?1:-1);
    if(hit?.map){
      hit.el.dispatchEvent(new window.WheelEvent('wheel',{...opts,clientX:ui.mx,clientY:ui.my,deltaY:delta*100}));
    }else ui.scrollY=clamp(ui.scrollY+delta*60,ui.scrollMax);
    return true;
  });
  const special=['M','P','L','Y','T','K','O','U','I','N','B','G','J','Z','X'];
  on('keyDown',e=>{
    if(e.alt||e.super)return;
    const is=name=>codes[name]!==undefined&&e.scancode===codes[name];
    const modal=ui.modal();
    if(is('ESCAPE')&&lock){releaseLock();return true;}
    if(is('F11')&&!e.repeat&&(ui.menu||modal)){win.setFullscreen(!win.fullscreen);return true;}
    if(is('F2')&&!e.repeat&&(!modal||modal.id==='atc-set')&&!ui.suspended&&(ui.menu||ui.worldCanvas)){
      releaseLock();
      document.getElementById('atc-gear')?.click();return true;
    }
    if(!modal&&!ui.menu){
      if(ui.suspended||!ui.worldCanvas)return;
      if(document.body.classList.contains('story-cinema')&&is('ESCAPE')){
        if(!e.repeat)ui.escape();
        return true;
      }
      if(is('ESCAPE')&&document.getElementsByClassName('bt-guide').length){
        if(!e.repeat)ui.escape();
        return true;
      }
      const letter=special.find(is);
      if(!letter)return;
      const code='Key'+letter;
      if(!e.repeat){
        captured.set(e.scancode,code);
        document.body.dispatchEvent(new window.KeyboardEvent('keydown',{...opts,key:letter.toLowerCase(),code}));
      }
      return true;
    }
    if(is('ESCAPE')){
      if(!e.repeat)ui.escape();
      return true;
    }
    const selected=document.activeElement;
    if(typing(selected)&&modal?.contains(selected)){
      if(is('BACKSPACE')||is('DELETE')){
        const i=selected.selectionStart;
        if(i!==null&&i===selected.selectionEnd){
          selected.setSelectionRange(is('BACKSPACE')?Math.max(0,i-1):i,is('DELETE')?i+1:i);
        }
        edit(selected,'');
      }else if(is('RETURN')){
        selected.dispatchEvent(new window.KeyboardEvent('keydown',{...opts,key:'Enter',code:'Enter'}));
      }else if(e.ctrl&&is('A'))selected.select();
      else if(e.ctrl&&is('V'))edit(selected,sdl.clipboard.getText());
      else if(is('LEFT')||is('RIGHT')||is('HOME')||is('END')){
        const i=is('HOME')?0:is('END')?selected.value.length:Math.max(0,(selected.selectionStart??0)+(is('LEFT')?-1:1));
        selected.setSelectionRange(i,i);
      }
      if(!is('TAB'))return true;
    }
    if(is('PAGEUP')||is('PAGEDOWN')){
      ui.scrollY=clamp(ui.scrollY+(is('PAGEUP')?-1:1)*(ui.viewport?.h??460)*.85,ui.scrollMax);
      return true;
    }
    const items=ui.hits.filter(h=>!h.scrollbar&&!h.canvas&&!h.el.disabled);
    if(!items.length)return true;
    const i=items.findIndex(h=>h.el===(ui.keys??selected));
    if((is('LEFT')||is('RIGHT'))&&i>=0&&adjust(items[i].el,is('LEFT')?-1:1))return true;
    if(is('TAB')||is('UP')||is('DOWN')||is('LEFT')||is('RIGHT')){
      const step=is('UP')||is('LEFT')||(is('TAB')&&e.shift)?-1:1;
      const target=items[(Math.max(i,-1)+step+items.length)%items.length].el;
      target.focus();ui.keys=target;
    }else if((is('RETURN')||is('SPACE'))&&!e.repeat)invoke(items[i<0?0:i]);
    else if(is('P')&&modal?.matches('.atc-phone-back')||is('M')&&modal?.id==='atc-map')ui.escape();
    else if(modal?.matches('.atc-phone-back')){
      const digit='123456789'.split('').find(is);
      if(digit)modal.dispatchEvent(new window.KeyboardEvent('keydown',{...opts,key:digit,code:'Digit'+digit,repeat:e.repeat}));
    }
    return true;
  });
  on('keyUp',e=>{
    const code=captured.get(e.scancode);
    if(code){
      captured.delete(e.scancode);
      document.body.dispatchEvent(new window.KeyboardEvent('keyup',{...opts,code}));return true;
    }
  });
  on('textInput',e=>{
    const el=document.activeElement;
    if(typing(el)&&ui.modal()?.contains(el)){edit(el,e.text);return true;}
  });
  ui.click=selector=>{
    const hit=ui.hits.find(h=>h.el.matches(selector));
    if(!hit)return false;
    const e={button:1,x:(hit.x+hit.w/2-640)*zoom()+win.width/2,y:(hit.y+hit.h/2-360)*zoom()+win.height/2};
    win.emit('mouseButtonDown',e);
    win.emit('mouseButtonUp',{...e});
    return true;
  };
  return ()=>{
    cancel();
    releaseLock();
    window.removeEventListener('blur',releaseLock);
    delete document.pointerLockElement;
    delete document.exitPointerLock;
    for(const [name,fn] of listeners)win.removeListener(name,fn);
    if(document.elementFromPoint===lookup)document.elementFromPoint=previous;
  };
}
