// Physical SDL scancodes give the same bindings on Czech and US keyboards.
export function keyCodes(scancodes){
  const names={SPACE:'Space',ESCAPE:'Escape',LSHIFT:'ShiftLeft',RSHIFT:'ShiftRight',
    LCTRL:'ControlLeft',RCTRL:'ControlRight',LEFT:'ArrowLeft',RIGHT:'ArrowRight',
    UP:'ArrowUp',DOWN:'ArrowDown',RETURN:'Enter',BACKSPACE:'Backspace'};
  for(const letter of 'WASDEFCVQHR')names[letter]='Key'+letter;
  for(let i=0;i<10;i++)names[i]='Digit'+i;
  for(const n of [1,6,8,9,10,11])names['F'+n]='F'+n;
  return new Map(Object.entries(names).map(([name,value])=>[scancodes[name],value]));
}

export function controls(win,sdl,canvas,command,active){
  const codes=keyCodes(sdl.keyboard.SCANCODE);
  const mouse=window.MouseEvent;
  const options={bubbles:true,cancelable:true};
  function keyboard(type,e){
    const code=codes.get(e.scancode);
    if(!code||e.alt||e.super||e.repeat)return;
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
    return {clientX:e.x*window.innerWidth/win.width,clientY:e.y*window.innerHeight/win.height};
  }
  function button(type,e){
    if(!active())return;
    if(e.button===3)win.setRelativeMouseMode(type==='mousedown');
    canvas.dispatchEvent(new mouse(type,{...options,...point(e),button:e.button-1}));
  }
  win.on('mouseButtonDown',e=>button('mousedown',e));
  win.on('mouseButtonUp',e=>button('mouseup',e));
  win.on('mouseMove',e=>{
    if(!active())return;
    const event=new mouse('mousemove',{...options,...point(e)});
    Object.assign(event,{movementX:e.dx,movementY:e.dy});
    canvas.dispatchEvent(event);
  });
  win.on('mouseWheel',e=>{
    if(active())canvas.dispatchEvent(new window.WheelEvent('wheel',{...options,deltaY:e.dy*(e.flipped?100:-100)}));
  });
  return ()=>{
    if(win.relativeMouseMode)win.setRelativeMouseMode(false);
    window.dispatchEvent(new window.Event('blur'));
  };
}
