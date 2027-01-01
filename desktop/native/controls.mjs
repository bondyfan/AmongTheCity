// Physical SDL scancodes give the same bindings on Czech and US keyboards.
export function keyCodes(scancodes){
  const names={SPACE:'Space',ESCAPE:'Escape',LSHIFT:'ShiftLeft',RSHIFT:'ShiftRight',
    LCTRL:'ControlLeft',RCTRL:'ControlRight',LEFT:'ArrowLeft',RIGHT:'ArrowRight',
    UP:'ArrowUp',DOWN:'ArrowDown',RETURN:'Enter',BACKSPACE:'Backspace'};
  for(const letter of 'WASDEFCVQHRU')names[letter]='Key'+letter;
  for(let i=0;i<10;i++)names[i]='Digit'+i;
  for(const n of [1,6,8,9,10,11])names['F'+n]='F'+n;
  return new Map(Object.entries(names).map(([name,value])=>[scancodes[name],value]));
}

export const panel={x:20,y:107,w:366,h:395};

export function backdrop(win,open,close){
  let press=null;
  function cancel(){press=null;}
  function pointer(down,id,x,y){
    if(!open()){cancel();return false;}
    const scale=Math.min(win.width/1280,win.height/720);
    const px=(x-win.width/2)/scale+640,py=(y-win.height/2)/scale+360;
    const outside=x>=0&&y>=0&&x<win.width&&y<win.height&&
      (px<panel.x||px>=panel.x+panel.w||py<panel.y||py>=panel.y+panel.h);
    if(down)press=outside?{id,x,y}:null;
    else if(press?.id===id){
      const click=outside&&Math.hypot(press.x-x,press.y-y)<7;
      cancel();
      if(click)close();
    }
    return true;
  }
  for(const name of ['blur','leave','resize','fingerCancel'])win.on(name,cancel);
  for(const name of ['fingerDown','fingerUp'])win.on(name,e=>{
    if(!e.mouse)pointer(name==='fingerDown',e.fingerId,e.x*win.width,e.y*win.height);
  });
  return {cancel,mouse(down,e){
    return e.button===1&&!e.touch?pointer(down,e.pen?'pen':'mouse',e.x,e.y):open();
  }};
}

export function controls(win,sdl,canvas,command,active,open,ui){
  const codes=keyCodes(sdl.keyboard.SCANCODE);
  const mouse=window.MouseEvent;
  const overlay=backdrop(win,open,()=>command('Escape'));
  const options={bubbles:true,cancelable:true};
  function keyboard(type,e){
    if(ui?.handled(e)&&type==='keydown')return;
    const code=codes.get(e.scancode);
    if(!code||e.alt||e.super||e.repeat)return;
    if(code==='Escape'&&document.querySelector('.welcome-film button')){
      if(type==='keydown')document.querySelector('.welcome-film button').click();
      return;
    }
    if(code==='Escape'||code==='Enter'||/^F\d+$/.test(code)){
      if(type==='keydown')command(code);
      return;
    }
    if(!active()&&type==='keydown')return;
    const key=code==='Space'?' ':e.key||code;
    canvas.dispatchEvent(new window.KeyboardEvent(type,{...options,key,code,shiftKey:e.shift,ctrlKey:e.ctrl}));
  }
  win.on('keyDown',e=>keyboard('keydown',e));
  win.on('keyUp',e=>keyboard('keyup',e));
  function point(e){
    const scale=Math.min(win.width/window.innerWidth,win.height/window.innerHeight);
    return {clientX:(e.x-win.width/2)/scale+window.innerWidth/2,
      clientY:(e.y-win.height/2)/scale+window.innerHeight/2};
  }
  function button(type,e){
    if(ui?.handled(e)||overlay.mouse(type==='mousedown',e)||!active())return;
    if(e.button===3&&!document.pointerLockElement)win.setRelativeMouseMode(type==='mousedown');
    canvas.dispatchEvent(new mouse(type,{...options,...point(e),button:e.button-1}));
  }
  win.on('mouseButtonDown',e=>button('mousedown',e));
  win.on('mouseButtonUp',e=>button('mouseup',e));
  win.on('mouseMove',e=>{
    if(ui?.handled(e)||!active())return;
    const event=new mouse('mousemove',{...options,...point(e)});
    Object.assign(event,{movementX:e.dx,movementY:e.dy});
    canvas.dispatchEvent(event);
  });
  win.on('mouseWheel',e=>{
    if(!ui?.handled(e)&&active())canvas.dispatchEvent(new window.WheelEvent('wheel',{...options,deltaY:e.dy*(e.flipped?100:-100)}));
  });
  return ()=>{
    overlay.cancel();
    if(win.relativeMouseMode)win.setRelativeMouseMode(false);
    window.dispatchEvent(new window.Event('blur'));
  };
}
