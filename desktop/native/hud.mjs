import {panel} from './controls.mjs';
import {createCanvas} from '@napi-rs/canvas';

const lime='#cff36b', white='#f9fbfd', muted='#bac5c9', ink='#10171bf0';
export class Hud{
  constructor(display,info){
    this.display=display;
    this.info=info;
    this.g=createCanvas(1280,720).getContext('2d');
  }
  box(x,y,w,h,fill=ink,r=10){
    const g=this.g;
    g.beginPath();g.roundRect(x,y,w,h,r);g.fillStyle=fill;g.fill();
  }
  text(s,x,y,size,color=white,weight=600,max=1100){
    const g=this.g;
    g.font=weight+' '+size+'px "Segoe UI", "Helvetica Neue", sans-serif';
    g.fillStyle=color;
    g.fillText(String(s),x,y,max);
  }
  mark(x,y){
    for(let i=0;i<3;i++)this.box(x+i*7,y-[10,18,14][i],5,[10,18,14][i],lime,1);
    this.text('AMONG THE CITY',x+28,y,16,white,800);
  }
  paint(a,state,meter,upload=true){
    const {g,display,info}=this;
    g.clearRect(0,0,1280,720);
    if(a.settings.showFps||meter.left){
      const fps=meter.fps;
      const dimensions=display.scene.width+' × '+display.scene.height;
      this.box(20,18,450,62);
      this.text(fps===null?'…':fps,35,60,30,fps!==null&&fps<30?'#ff8b74':lime,800,63);
      this.text('FPS',101,58,14,muted);
      this.box(143,31,1,36,'#405054',0);
      this.text(info.name,159,44,16,white,700,297);
      this.text([info.backend.toUpperCase(),dimensions,document.querySelector('select[name="preset"] option:checked')?.textContent||a.settings.preset].join('   ·   '),159,65,13,muted);
      if(!info.software&&info.backend==='d3d12'&&!/RTX/i.test(info.name)){
        this.box(20,82,450,6,'#ff815e',3);
      }
    }
    const label=meter.left?'Měření FPS    '+meter.left+' s':state.message||'F8   Změřit FPS     ·     F1   Ovládání';
    const width=Math.min(680,Math.max(260,label.length*8.6+28));
    this.box(1260-width,18,width,40,meter.left?lime:ink);
    this.text(label,1276-width,44,15,meter.left?'#152115':white,650,width-32);
    const map=a.minimap?.snapshot(this.map??=document.createElement('canvas'));
    if(map?.width>0)g.drawImage(map.getContext('2d').canvas,19,541,160,160);
    const hint=document.getElementById('action-hint');
    const line=hint&&!hint.classList.contains('hidden')?hint.textContent.trim():'';
    if(line){
      const size=Math.min(760,Math.max(150,line.length*8.8+36));
      this.box(640-size/2,648,size,44);
      this.text(line,656-size/2,676,16,white,600,size-32);
    }
    if(a.game.car||a.player.bike||a.game.heli||a.game.jet){
      this.box(1070,619,190,80);
      this.text(document.getElementById('speed-num').textContent||'0',1087,674,40,white,800,90);
      this.text('km/h',1190,674,18,lime);
    }
    if(state.paused||state.help){
      if(state.paused)this.box(0,0,1280,720,'#070d1370',0);
      this.box(panel.x,panel.y,panel.w,panel.h,'#10171bf5',16);
      this.mark(43,147);
      this.text(state.paused?'Pauza':'Volná hra',41,192,28,white,800);
      const entries=[['W A S D','Pohyb a řízení'],['E   /   F','Nastoupit   /   světla'],['Podrž F','Start / vypnutí při stání'],['Podrž U','Doplnit u stojanu'],['Pravá myš','Rozhlížení'],['C   /   kolečko','Pohled   /   zoom'],['F6   /   F11','Rozlišení   /   celá obrazovka'],
        ['F8   /   F9','Měřit 30 s   /   kopírovat výsledek'],['F10',state.muted?'Zapnout zvuk':'Ztlumit zvuk']];
      for(const [i,[key,desc]] of entries.entries()){
        this.text(key,43,224+i*27,15,lime,700,109);
        this.text(desc,161,224+i*27,15,white,500,206);
      }
      this.text(state.paused?'Esc   Pokračovat      ·      Alt + F4   Ukončit':'F1   Skrýt nápovědu      ·      Esc   Pauza',43,474,15,muted,600,319);
    }
    if(upload)display.updateHud(g,true);
  }
}
