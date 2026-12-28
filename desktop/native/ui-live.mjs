import {visible,label,soft,white,accent,line,clamp} from './ui-canvas.mjs';

const find=q=>document.querySelector(q);
const get=q=>label(find(q));
const ink='#0b131fed';
const width=(str,max=360)=>clamp(34+str.length*8.6,max,125);

export function mapBounds(){
  // jsdom provides the controls but no layout. Let WorldMap measure the
  // same rectangle the SDL projection uses before its first open.
  const body=find('#atc-map .atc-map-body');
  if(!body||Object.hasOwn(body,'clientWidth'))return;
  const canvas=body.querySelector('canvas');
  Object.defineProperties(body,{
    clientWidth:{configurable:true,value:1148},
    clientHeight:{configurable:true,value:490},
  });
  canvas.getBoundingClientRect=()=>({x:66,y:135,left:66,top:135,right:1214,bottom:625,width:1148,height:490});
}
export function paintMap(ui,root){
  mapBounds();
  const q=s=>root.querySelector(s);
  ui.panel(50,27,1180,666,label(q('h2')),'',q('.atc-map-close'));
  ui.text(label(q('.atc-map-stat')),158,57,14,soft,600,390);
  const buttons=root.querySelectorAll('.atc-map-head button:not(.atc-map-close)');
  ui.buttons(buttons,570,40,590,34);
  const layers=q('#map-layers');
  if(visible(layers)){
    const landscape=layers.querySelector('input');
    ui.button(landscape,66,92,157,34,{text:label(q('.map-land-label')),active:landscape.checked});
    ui.button(q('.map-land-info'),232,92,108,34,{text:'Legenda'});
    ui.buttons(layers.querySelectorAll('button[data-layer]'),350,92,695,34);
  }
  const cv=q('.atc-map-body canvas');
  ui.g.drawImage(cv.getContext('2d').canvas,66,135,1148,490);
  ui.hit(cv,66,135,1148,490,null,{canvas:true,map:true});
  const detail=q('.atc-map-detail');
  if(visible(detail))ui.text(label(detail),68,642,14,accent,600,1130);
  ui.text(label(q('.atc-map-hint')),68,667,14,soft,600,1130);
  const legend=q('#map-land-legend[open]');
  if(legend){
    ui.hits=[];
    ui.panel(310,54,660,612,label(legend.querySelector('h3')),'',legend.querySelector('button'));
    const body=legend.querySelector('.map-legend-body');
    ui.area(body,333,130,613,515,y=>ui.content(body,333,y,613));
  }
}

function status(ui){
  const money=get('#money .mn-val'),clock=get('#tod-clock');
  if(clock||money){
    ui.box(1015,126,244,86,ink);
    ui.text(clock,1032,147,16,soft,600,84);
    ui.text(money,1243,147,19,white,750,128,'right');
    let y=166;
    for(const [cls,color] of [['hp','#74e49d'],['ar','#8aafff'],['en','#ffb478']]){
      const bar=find('.vt-'+cls);
      if(!visible(bar))continue;
      const fraction=parseFloat(bar.firstElementChild.style.width)/100;
      if(!Number.isFinite(fraction))continue;
      ui.box(1031,y,212,7,'#35414a',3);
      if(fraction>0)ui.box(1031,y,212*fraction,7,color,3);
      y+=13;
    }
  }
  const wanted=find('#wanted');
  if(visible(wanted)){
    const n=wanted.querySelectorAll('.on').length;
    ui.box(1081,218,178,38,ink);
    ui.text('★ '.repeat(n)+'☆ '.repeat(5-n),1170,236,21,'#ffd663',800,160,'center');
  }
  const place=find('#place-hud');
  const street=[get('.pl-town'),get('.pl-street')].filter(Boolean).join('   ·   ');
  if(street&&visible(place)){
    const w=width(street);
    ui.box(19,497,w,35,ink);
    ui.text(street,33,514,14,white,650,w-26);
  }
  const nav=find('#nav-hud');
  if(visible(nav)){
    ui.box(190,600,213,38,ink);
    ui.text(get('.nv-dist')+'   '+get('.nv-eta'),204,619,16,white,650,185);
  }
  const ammo=find('#foot-ammo');
  if(visible(ammo)){
    ui.box(1055,503,205,52,ink);
    ui.text(get('#foot-ammo small'),1068,520,15,white,700,95);
    ui.text(get('#foot-ammo div'),1247,520,17,accent,750,80,'right');
    ui.text(get('#foot-ammo strong'),1068,541,13,soft,600,175);
  }
  if(visible(find('#foot-sight'))||visible(find('#reticle'))){
    ui.box(627,359,26,2,white,1);
    ui.box(639,347,2,26,white,1);
  }
  const fuel=find('#fuel');
  if(visible(fuel)){
    ui.box(1070,568,190,43,ink);
    ui.text(get('.fu-type')+'   '+get('.fu-range'),1084,583,13,soft,600,161);
    const f=parseFloat(fuel.querySelector('.fu-bar i')?.style.width);
    if(f>0)ui.box(1084,597,1.61*f,5,accent,2);
  }
  const speed=find('#limit-sign');
  if(visible(speed)&&visible(find('#speedo'))){
    ui.box(1003,626,57,57,'#df3433',29);
    ui.box(1009,632,45,45,white,23);
    ui.text(label(speed),1031,654,19,'#121315',800,43,'center');
  }
  const damage=find('#car-damage');
  if(visible(damage)){
    const g=ui.g;
    ui.box(1007,371,253,119,ink);
    g.save();g.translate(1019,382);g.scale(.73,.73);
    for(const node of damage.querySelectorAll('path,rect')){
      const color={minor:'#ffc562',major:'#ff7064'}[node.dataset.level];
      g.fillStyle=g.strokeStyle=color||'#788899';
      if(node.matches('path')){
        const path=new Path2D(node.getAttribute('d'));
        if(node.matches('.cd-shell,.cd-engine')){g.lineWidth=2;g.stroke(path);}
        else g.fill(path);
      }else{
        const coord=name=>Number(node.getAttribute(name));
        g.fillRect(coord('x'),coord('y'),coord('width'),coord('height'));
      }
    }
    g.restore();
    let y=389;
    for(const item of damage.querySelector('.cd-details')?.children??[]){
      if(!label(item))continue;
      ui.text(label(item),1090,y,14,item.dataset.level==='major'?'#ff8b76':white,650,151);
      y+=20;
    }
  }
  if(visible(find('#car-model')))ui.text(get('#car-model'),1166,689,13,soft,600,166,'center');
}

function notifications(ui){
  const banner=find('#atc-net-banner');
  if(visible(banner)){
    ui.box(350,87,580,43,'#662d2aeb');
    ui.text(label(banner),640,108,16,white,750,560,'center');
  }
  const net=find('.atc-net-net:not(.atc-net-hide)');
  let y=98;
  if(net){
    ui.box(20,y,392,46,ink);
    ui.text(get('.atc-net-me'),34,y+22,15,soft,650,154);
    ui.button(net.querySelector('button'),195,y+5,91,36,{size:14});
    const friends=find('.atc-friend-hud');
    if(visible(friends))ui.button(friends,292,y+5,113,36,{size:14});
    y+=54;
  }
  const notices=document.querySelectorAll('.atc-toast:not(.out),.atc-net-toast:not([data-out])');
  for(const node of [...notices].slice(-4)){
    const title=node.querySelector('.tt-text')?.firstChild?.textContent||label(node.lastElementChild);
    const sub=label(node.querySelector('.tt-sub'));
    const h=sub?63:41;
    const w=Math.min(428,Math.max(width(title,428),width(sub,428)));
    ui.box(20,y,w,h,ink,8,line);
    ui.text(title,35,y+20,15,node.matches('.warn,.k-error')?'#ffab91':white,700,w-28);
    ui.text(sub,35,y+43,13,soft,550,w-28);
    y+=h+7;
  }
}

function story(ui){
  const door=find('.atc-tailor');
  if(visible(door))ui.button(door,444,583,392,44);
  const cold=find('.atc-chill');
  if(visible(cold)){
    ui.box(416,224,448,42,ink);
    ui.text(label(cold),640,245,15,'#acdfff',650,425,'center');
  }
  const call=find('.kb-banner');
  if(visible(call)){
    ui.box(430,143,420,81,ink,12,line);
    ui.text(get('.kb-who strong'),451,170,21,white,800,125);
    ui.text(get('.kb-who small'),451,197,14,soft,550,135);
    ui.button(call.querySelector('.kb-yes'),587,160,139,46,{fill:'#1b6748'});
    ui.button(call.querySelector('.kb-no'),734,160,101,46,{fill:'#833b3c'});
  }
  const mark=find('.kb-pin');
  if(visible(mark)){
    const x=clamp(parseFloat(mark.style.left)*12.8,1155,125);
    const y=clamp(parseFloat(mark.style.top)*7.2,680,40);
    if(Number.isFinite(x+y)){
      ui.box(x-117,y-18,234,36,ink);
      ui.text(label(mark),x,y,15,white,700,215,'center');
    }
  }
  const mission=find('.kb-trip:not([hidden]), #objective:not(.hidden), .journey-heading:not([hidden])');
  if(visible(mission)&&label(mission)){
    const title=label(mission.querySelector('b,.ob-title,strong'));
    const hint=mission.id==='objective'?['.ob-where','.ob-dist','.ob-keys'].map(get).filter(Boolean).join('  ·  '):
      label(mission.querySelector('span'));
    ui.box(409,505,462,77,ink);
    ui.text(title,427,529,18,accent,750,425);
    ui.text(hint,427,557,15,white,600,425);
  }
  const skip=find('.journey-skip');
  if(visible(skip))ui.button(skip,995,265,261);
  const caption=find('.journey-caption');
  if(visible(caption)&&label(caption)){
    ui.box(215,590,850,75,ink);
    ui.text(label(caption.querySelector('b')),640,610,15,accent,700,780,'center');
    ui.text(label(caption.querySelector('p')),640,641,18,white,650,790,'center');
  }
  const card=find('.story-over.on,.busted-card.on,#banner:not(.hidden)');
  if(card&&label(card)){
    const heading=label(card.querySelector('strong'))||label(card);
    ui.box(0,0,1280,720,'#070d17ae',0);
    ui.text(heading,640,334,62,white,850,1020,'center');
    ui.text(label(card.querySelector('span')),640,405,20,accent,650,925,'center');
  }
  const hospital=find('.hospital-return');
  if(hospital){
    ui.box(400,537,480,106,ink);
    ui.text(label(hospital.firstElementChild),640,562,18,white,700,460,'center');
    ui.button(hospital.lastElementChild,545,586,190,40);
  }
}

function cinema(ui,film){
  const g=ui.g;
  g.clearRect(0,0,1280,720);
  const title=film.querySelector('.wf-title');
  const caption=get('.wf-text');
  const matte=film.querySelector('.wf-matte');
  if(visible(matte)){
    g.save();g.globalAlpha=Number(matte.style.opacity||1);
    ui.box(0,0,1280,31,'#030507',0);ui.box(0,689,1280,31,'#030507',0);
    g.restore();
  }
  if(visible(title)){
    g.save();g.globalAlpha=Number(title.style.opacity||1);
    g.shadowColor='#080a0b';g.shadowBlur=16;
    ui.text(label(title.querySelector('small')),80,480,22,white,650);
    ui.text(title.lastChild.textContent,75,546,82,white,850);
    g.restore();
  }
  if(caption){
    const w=Math.min(800,caption.length*11+45);
    ui.box(640-w/2,591,w,48,'#080e16d1');
    ui.text(caption,640,615,19,white,650,w-24,'center');
  }
  ui.button(film.querySelector('button'),1065,628,175,40,{text:'Esc   Přeskočit',size:15,fill:'#090d17bd'});
}
export function paintLive(ui,game){
  const film=find('.welcome-film');
  if(film)return cinema(ui,film);
  ui.gear(1131,74);
  if(visible(find('#hud')))status(ui);
  if(game)story(ui);
  notifications(ui);
}
