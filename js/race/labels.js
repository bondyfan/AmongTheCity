import { Vector3 } from 'three';
import { el } from '../panel.js';

// Project after the game's camera has moved. The two fixed slots can stack
// without asking the browser for layout on every frame.
export function ghostLabels() {
  const point=new Vector3();
  const labels=[el('div','db-tag'),el('div','db-tag is-own')];
  for (const label of labels) {
    label.hidden=true;
    label.append(el('span'));
  }
  labels[1].append(' · Tvůj rekord');
  document.body.append(...labels);
  const hints=document.getElementsByClassName('car-camera-hint');
  let prompt,rect,w,h;
  function place(label,x,y,align=-50) {
    label.style.transform='translate('+Math.round(x)+'px,'+Math.round(y)+'px) translate('+align+'%,-100%)';
    label.hidden=false;
  }
  return (camera,car,active=[])=>{
    let first=null;
    const compact=innerWidth<=620 || innerHeight<=480;
    const width=Math.min(compact?148:188,innerWidth-12);
    const height=compact?23:27;
    if (hints[0]!==prompt || w!==innerWidth || h!==innerHeight) {
      prompt=hints[0];
      rect=prompt?.getBoundingClientRect();
      w=innerWidth; h=innerHeight;
    }
    if (active.length) camera.updateMatrixWorld();
    for (const [i,label] of labels.entries()) {
      const ghost=active.find(g=>g.personal===!!i);
      label.hidden=true;
      if (!ghost) continue;
      const p=ghost.pose;
      const d=Math.hypot(car.x-p.x,car.z-p.z);
      if (d<1.6 || d>145) continue;
      point.set(p.x,p.y+1.95,p.z).project(camera);
      if (point.z<0 || point.z>=1 || Math.abs(point.x)>1 || Math.abs(point.y)>1) continue;
      const half=width/2+5;
      const x=Math.max(half,Math.min(innerWidth-half,(1+point.x)*innerWidth/2));
      let y=(1-point.y)*innerHeight/2-6;
      const base=innerHeight<=480 ? 66 : 110;
      const top=rect && x+half>rect.left && x-half<rect.right ? Math.max(base,rect.bottom+5) : base;
      if (y>innerHeight*.72 || y<base+height-10 || y<top+height-24) continue;
      y=Math.max(top+height,y);
      const title=ghost.live ? 'Živě · '+ghost.name : ghost.name;
      if (label.firstChild.textContent!==title) {
        label.firstChild.textContent=title;
        if (ghost.live) label.style.setProperty('--ghost','#ff947c');
        else label.style.removeProperty('--ghost');
      }
      if (first && Math.abs(first.x-x)<width && Math.abs(first.y-y)<height) {
        // The rear view has very little sky on a phone in landscape.
        // Split left and right when the upper label would hit the clock.
        if (first.y-height<top+height) {
          const middle=Math.max(width+4,Math.min(innerWidth-width-4,(first.x+x)/2));
          const side=first.x<x ? 1 : -1;
          place(first.label,middle-3*side,first.y,side>0?-100:0);
          place(label,middle+3*side,y,side>0?0:-100);
          continue;
        }
        y=first.y-height;
      }
      place(label,x,y);
      first={label,x,y};
    }
  };
}
