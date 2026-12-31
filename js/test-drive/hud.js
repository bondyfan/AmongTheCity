import { el } from '../panel.js';
import { SITE, GATE, approachExit, duration } from './course.js';

const svgNS='http://www.w3.org/2000/svg';
function element(tag,attrs) {
  const node=document.createElementNS(svgNS,tag);
  for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);
  return node;
}

export function driveHud(clock,finish,restart) {
  const root=el('section','td-hud panel'), course=clock.course;
  root.setAttribute('aria-label','Zkušební jízda');
  const route=element('svg',{viewBox:'-492 -320 984 640','aria-hidden':'true'});
  const trace=course.nodes.filter((_,i)=>!(i%3)).map(p=>Math.round(p.x)+','+Math.round(p.z)).join(' ');
  const dot=element('circle',{r:34,fill:'#fff',stroke:'#0b827b','stroke-width':15});
  route.append(element('polygon',{points:trace,fill:'none',stroke:'#69dec7','stroke-width':26,'stroke-linejoin':'round'}),
    element('rect',{x:GATE-20,y:-318,width:40,height:60,fill:'#ff705b'}),dot);
  const times=el('div','td-times'),title=el('b'),time=el('strong'),record=el('small');
  times.append(title,time,record);
  const guide=el('div','td-guide');
  const controls=el('div','td-actions');
  for(const [key,text,run] of [['R','Na start',restart],['E','Vrátit vůz',finish]]) {
    const b=el('button');
    b.type='button';
    b.append(el('kbd','',key),text);
    b.onclick=()=>{b.blur();run();};
    controls.append(b);
  }
  root.append(route,times,guide,controls);
  document.getElementById('hud').append(root);
  let delay=0;
  function tick(dt,car) {
    const x=car.x-SITE.x,z=car.z-SITE.z;
    clock.step(dt,x,z);
    if((delay-=dt)>0)return;
    delay=.045;
    dot.setAttribute('cx',x);
    dot.setAttribute('cy',z);
    title.textContent='Brno  /  '+(clock.lap?'Kolo '+clock.lap:'3,70 km');
    time.textContent=duration(clock.elapsed);
    record.textContent='Nejlepší  '+duration(clock.best);
    const s=clock.sample.s ?? 0;
    const turn=course.bends.find(b=>b.s>s) ?? course.bends[0];
    const metres=Math.round(((turn.s-s+course.length)%course.length)/10)*10;
    const fleeing=approachExit(car.x,car.z);
    const warn=fleeing || clock.back>16 || car.damage>=1 || (!clock.valid && !!clock.lap);
    guide.classList.toggle('warn',warn);
    guide.textContent=fleeing ? 'Výjezd z areálu · 6 hvězd!' :
      car.damage>=1 ? 'Vůz je poškozený · vrať se na start' :
      clock.back>16 ? 'Opačný směr' :
      !clock.valid && clock.lap ? 'Neplatné kolo · pokračuj přes cíl' :
      clock.hold ? clock.message : !clock.lap ? 'Čas běží od průjezdu bránou' :
      (turn.side>0?'↱ ':'↰ ')+turn.name+' · '+metres+' m · '+turn.speed+' km/h';
  }
  return {tick,dispose:()=>root.remove()};
}
