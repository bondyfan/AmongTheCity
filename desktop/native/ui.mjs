import {Characters} from './ui-character.mjs';
import {attach} from './ui-input.mjs';
import {label,soft,accent,white} from './ui-canvas.mjs';
import {paintLive,paintMap,mapBounds} from './ui-live.mjs';

export class NativeUI extends Characters {
  constructor(options){
    super(options);
    this.menu=false;
    this.detach=attach(this);
    this.image('/assets/menu/trida-miru.jpg');
    this.image('/assets/loading/pardubice.webp');
    this.observeMap=new MutationObserver(()=>{
      if(document.getElementById('atc-map')){
        mapBounds();
        this.observeMap.disconnect();
      }
    });
    this.observeMap.observe(document.body,{childList:true});
    const proto=window.HTMLElement.prototype;
    proto.scrollTo??=function(x,y){this.scrollTop=y??x.top??0;};
    proto.scrollIntoView??=function(){};
    const dialog=window.HTMLDialogElement?.prototype;
    if(dialog){
      dialog.showModal??=function(){this.open=true;};
      dialog.close??=function(){this.open=false;this.dispatchEvent(new window.Event('close'));};
    }
  }
  dispose(){
    this.observeMap.disconnect();this.detach();this.images.clear();this.hits=[];
  }
  modal(){
    return document.getElementById('atc-creator')||document.getElementsByClassName('atc-pn-back atc-open')[0]
      ||(document.getElementsByClassName('bt-veil')[0]?.hidden===false?document.getElementsByClassName('bt-veil')[0]:null)
      ||(document.getElementById('atc-set')?.classList.contains('atc-open')?document.getElementById('atc-set'):null)
      ||(document.getElementById('atc-map')?.classList.contains('atc-open')?document.getElementById('atc-map'):null);
  }
  get open(){return this.menu||!!this.modal();}
  escape(){
    document.body.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true,cancelable:true}));
  }
  gear(x,y){
    this.button(document.getElementById('atc-gear'),x,y,129,40,{text:'Nastavení   F2',size:14,fill:'#101925e6'});
  }
  welcome(menu){
    const find=selector=>menu?.querySelector(selector);
    const g=this.g;
    const bg=this.image('/assets/menu/trida-miru.jpg')||this.image('/assets/loading/pardubice.webp');
    this.box(0,0,1280,720,'#090e14',0);
    if(bg){
      const cover=Math.max(1280/bg.width,720/bg.height);
      const w=bg.width*cover,h=bg.height*cover;
      g.drawImage(bg,205+(1280-w)*.49,(720-h)*.45,w,h);
    }
    const shade=g.createLinearGradient(0,0,1280,0);
    for(const [x,a] of [[.16,1],[.24,.90],[.34,.64],[.52,.16],[.69,0]])shade.addColorStop(x,'rgba(9,14,20,'+a+')');
    g.fillStyle=shade;g.fillRect(0,0,1280,720);
    const floor=g.createLinearGradient(0,720,0,475);
    floor.addColorStop(0,'#070e16fa');floor.addColorStop(.4,'#080e1780');floor.addColorStop(1,'#080e1700');
    g.fillStyle=floor;g.fillRect(0,475,1280,245);
    g.save();
    g.translate(84,286);g.transform(1,0,-.16,1,0,0);
    const words=Array.from(menu?.querySelectorAll('h1 .w')??[],label);
    for(const [i,s] of [words[0],words.slice(1).join(' ')].entries()){
      g.font='900 74px "Arial Black","Helvetica Neue","Segoe UI",sans-serif';
      g.lineWidth=2;g.fillStyle=g.strokeStyle=i?'#ff924a':white;
      const offset=i?-3:-67;
      g.strokeText(s||'',0,offset,373);
      g.fillText(s||'',0,offset,373);
    }
    g.restore();
    for(const [i,b] of [...menu.querySelectorAll('.atc-menu-card > button')].entries()){
      const y=324+92*i;
      const over=this.hit(b,85,y,358,79);
      const primary=b.classList.contains('atc-welcome');
      const color=primary?'#141718':b.disabled?'#adb5c2':white;
      const fill=primary?over?'#ffb177':'#ff924a':over?'#243345':'#15202de6';
      this.box(85,y,358,79,fill,7,primary?null:over?accent:'#ffffff59');
      const note=label(b.querySelector('small'));
      this.text(b.getAttribute('aria-label'),106,y+(note?28:40),26,color,800,265);
      this.text(note,107,y+56,13,color,550,274);
      g.save();g.translate(394,y+24);g.scale(1.35,1.35);
      g.strokeStyle=g.fillStyle=color;g.lineWidth=1.8;g.lineJoin=g.lineCap='round';
      for(const path of b.querySelectorAll('svg path')){
        const shape=new Path2D(path.getAttribute('d'));
        if(primary)g.fill(shape);else g.stroke(shape);
      }
      for(const circle of b.querySelectorAll('circle')){
        g.beginPath();g.arc(+circle.getAttribute('cx'),+circle.getAttribute('cy'),+circle.getAttribute('r'),0,2*Math.PI);g.stroke();
      }
      g.restore();
    }
    this.button(find('.atc-account'),834,20,168,40,{fill:'#101925e6',size:14});
    this.gear(1011,20);
    const full=find('.atc-fullscreen');
    this.button(full,1149,20,51,40,{text:'F11',fill:'#101925e6',size:14,action:()=>this.win.setFullscreen(!this.win.fullscreen)});
    this.paragraph(label(find('.atc-menu-notice')),86,510,385,15,'#ffb986');
    this.text('WASD   Pohyb      ·      E   Nastoupit      ·      M   Mapa      ·      P   Mobil      ·      C   Pohled',85,633,14,white,650,750);
    this.text(this.info.name+'   ·   WebGPU   ·   '+this.info.backend.toUpperCase(),85,657,13,soft,550,940);
    this.paragraph(label(find('.atc-menu-credit')),85,674,1008,11,'#abb8c6');
    this.text(label(find('.atc-film-place b')),1211,650,18,white,800,190,'right');
    this.text(label(find('.atc-film-place small')),1211,674,14,soft,600,190,'right');
  }
  paint({menu,game,suspended=false}){
    this.menu=!!menu;
    this.suspended=suspended;
    this.syncPointer(game);
    this.hits=[];this.card=null;this.viewport=null;
    const root=this.modal();
    if(root!==this.lastRoot){
      if(root&&game?.input)window.dispatchEvent(new window.Event('blur'));
      this.lastRoot=root;this.scrollOwner=null;this.keys=null;
    }
    if(suspended)return;
    const home=menu&&document.getElementById('atc-menu');
    const g=this.g;
    g.save();
    try{
      if(home)this.welcome(home);
      else if(!menu){
        const guide=document.getElementsByClassName('bt-guide')[0];
        if(guide&&!guide.hidden)this.buttons(guide.querySelectorAll('button'),368,605,764,48);
        else paintLive(this,game);
      }
      if(!root)return;
      this.hits=[];
      if(root.id==='atc-set')this.settings(root);
      else if(root.id==='atc-map')paintMap(this,root);
      else if(root.classList.contains('bt-veil'))this.shop(root);
      else if(root.id==='atc-creator'||root.querySelector('.fp-stage,.fit-view'))this.character(root);
      else this.ordinary(root);
    }finally{g.restore();}
  }
}
