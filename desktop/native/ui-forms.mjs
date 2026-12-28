import {settingsRows} from './settings-ui.mjs';
import {Surface,visible,label,soft,white,accent,line,ink} from './ui-canvas.mjs';

export class Forms extends Surface {
  check(el,x,y,w,text){
    const over=this.hit(el,x,y,w,37);
    this.text(text,x,y+18,15,over?white:soft,600,w-70);
    this.box(x+w-45,y+7,44,22,el.checked?accent:'#314151',11,over?'#ffd4ae':line);
    this.box(x+w-(el.checked?20:42),y+10,16,16,el.checked?ink:white,8);
  }
  slider(el,x,y,w){
    const min=Number(el.min||0),max=Number(el.max||100);
    const value=(Number(el.value)-min)/Math.max(.0001,max-min);
    const over=this.hit(el,x,y,w,34);
    this.box(x,y+15,w,5,'#39495b',2);
    if(value>0)this.box(x,y+15,w*value,5,el.disabled?soft:accent,2);
    this.box(x+w*value-7,y+10,14,14,over?white:el.disabled?soft:accent,7);
  }
  field(el,x,y,w,text=''){
    if(el.type==='checkbox'||el.type==='radio'){
      this.check(el,x,y,w,text||label(el.parentElement));return y+39;
    }
    const col=text?Math.round((w<450 ? .42 : .49)*w):0;
    this.text(text,x,y+19,15,soft,600,col-8);
    x+=col;w-=col;
    if(el.tagName==='SELECT'){
      const change=step=>{
        el.selectedIndex=(el.selectedIndex+el.options.length+step)%el.options.length;
        el.dispatchEvent(new window.Event('change',{bubbles:true}));
      };
      this.button(el,x,y+1,36,35,{text:'‹',action:()=>change(-1),size:22});
      this.button(el,x+w-36,y+1,36,35,{text:'›',action:()=>change(1),size:22});
      this.hit(el,x+37,y+1,w-74,35,()=>change(1));
      this.text(label(el.options[el.selectedIndex]),x+w/2,y+18,15,white,650,w-88,'center');
    }else if(el.tagName==='BUTTON'){
      this.button(el,x,y,w,36,{primary:el.classList.contains('primary')});
    }else if(el.type==='range'){
      this.slider(el,x+10,y,w-86);
      this.text(label(el.parentElement.querySelector('output'))||el.value,x+w-6,y+18,15,white,700,60,'right');
    }else{
      const focus=document.activeElement===el;
      const over=this.hit(el,x,y,w,38);
      this.box(x,y,w,38,'#080e16',7,focus?accent:over?soft:line);
      this.text(el.value||el.placeholder,x+12,y+18,16,el.value?white:soft,550,w-24);
      if(focus&&Math.floor(performance.now()/480)%2===0){
        const len=this.g.measureText(el.value.slice(0,el.selectionStart??el.value.length)).width;
        this.box(x+13+Math.min(w-25,len),y+10,1,18,accent,0);
      }
    }
    return y+45;
  }
  settings(root){
    const x=184,w=912;
    const find=q=>root.querySelector(q);
    this.panel(x-24,28,w+48,664,label(find('h2')),'',find('.atc-set-close'));
    const full=find('.atc-set-head .atc-fullscreen');
    this.button(full,x+w-248,40,198,36,{text:this.win.fullscreen?'Zpět do okna   F11':'Celá obrazovka   F11',
      action:()=>this.win.setFullscreen(!this.win.fullscreen)});
    const tabs=root.querySelectorAll('.atc-set-tab');
    this.buttons(tabs,x,102,w,38);
    const fields=settingsRows();
    this.area(find('.atc-set-page.on'),x,155,w,520,y=>{
      let second=false;
      for(const row of fields){
        const {control,section,value,label:title}=row;
        if(control?.matches('.atc-set-tab,.atc-set-close,.atc-fullscreen'))continue;
        const preset=control?.name==='preset';
        const cell=!preset&&(value||control&&control.tagName!=='BUTTON')&&title.length<37;
        if(!cell&&second){second=false;y+=57;}
        if(cell||preset){
          const width=preset?w:(w-10)/2;
          const left=second?x+width+10:x;
          this.box(left,y,width,49,preset?'#263248':'#151f2d',8,preset?'#455b7b':line);
          if(control)this.field(control,left+12,y+6,width-24,title);
          else{
            this.text(title,left+12,y+24,14,'#99a4ae',600,width*.55);
            this.text(value,left+width-12,y+24,14,soft,650,width*.4,'right');
          }
          if(second||preset)y+=57;
          second=!second&&!preset;
        }else if(section){
          this.box(x,y+7,w,1,line,0);
          this.text(title,x,y+31,18,accent,750,w);
          y+=52;
        }else if(!control){
          y=this.paragraph(title,x,y+1,w,14,'#aabacd')+10;
        }else y=this.field(control,x,y,w,control.tagName==='BUTTON'&&!value?'':title);
      }
      return y+(second?57:0);
    });
  }
  content(root,x,y,w){
    for(const node of root.childNodes){
      if(node.nodeType===3){
        if(node.textContent.trim())y=this.paragraph(label(node),x,y,w,15)+6;
        continue;
      }
      if(node.nodeType!==1||!visible(node)||node.matches('script,style,svg,[aria-hidden=true],input[type=hidden],a'))continue;
      if(node.matches('button,[role=button]')){
        const heading=node.querySelector('strong');
        const sub=node.matches('.mp-world')?node.lastElementChild:node.querySelector('small');
        if(heading&&sub){
          const rows=this.lines(label(sub),w-32,14);
          const height=50+rows.length*20;
          const over=this.hit(node,x,y,w,height);
          this.box(x,y,w,height,over?'#273a4d':'#182430',8,over?accent:line);
          this.text(label(heading),x+14,y+21,18,node.disabled?soft:white,750,w-170);
          this.text(label(node.querySelector('.mp-profile small')),x+w-15,y+21,14,node.disabled?soft:'#91ebcc',600,135,'right');
          for(const [i,s] of rows.entries())this.text(s,x+14,y+46+i*20,14,soft,500,w-32);
          y+=height+9;
        }else{
          const primary=node.matches('.primary,.fp-go,.mp-google button,.atc-btn:not(.ghost):not(.danger)');
          const text=node.getAttribute('aria-label')||label(node);
          this.button(node,x,y,w,42,{text,primary,size:16});y+=51;
        }
      }else if(node.matches('label')&&node.querySelector('select,input,textarea')){
        const field=node.querySelector('select,input,textarea');
        const title=field.getAttribute('aria-label')||label(node.querySelector('strong,span'))||node.firstChild?.textContent?.trim();
        y=this.field(field,x,y,w,title);
        const info=node.querySelector('strong+span');
        if(info)y=this.paragraph(label(info),x,y,w,14)+6;
      }else if(node.matches('select,input,textarea'))y=this.field(node,x,y,w);
      else if(node.matches('canvas')){
        const source=this.portrait(node)??node.getContext('2d')?.canvas;
        if(source?.width){
          const h=Math.min(300,w*source.height/source.width);
          this.g.drawImage(source,x,y,w,h);y+=h+10;
        }
      }else if(node.matches('p,strong,h2,h3,h4,time,small,[role=status]')&&!node.querySelector('input,button,select')){
        const strong=node.matches('strong,h2,h3,h4');
        const warn=node.matches('.mp-note,.error,.warn');
        if(label(node))y=this.paragraph(label(node),x,y,w,strong?19:15,warn?'#ffbf95':strong?white:soft,strong?750:500)+11;
      }else if(node.matches('.ph-apps')){
        for(const [i,b] of [...node.querySelectorAll('button')].entries()){
          const left=x+i%3*(w+8)/3,top=y+Math.floor(i/3)*86;
          const over=this.hit(b,left,top,w/3-6,77);
          this.box(left,top,w/3-6,77,over?'#34485b':'#1f2c3c',10,over?accent:line);
          const mid=left+(w/3-6)/2;
          const names=['↗','★','…','●','▤','Kč'];
          this.text(names[i],mid,top+23,21,i%2?accent:'#9dd4fb',800,86,'center');
          this.text(label(b.lastElementChild),mid,top+54,14,white,650,w/3-14,'center');
        }
        y+=172;
      }else y=this.content(node,x,y,w);
    }
    return y;
  }
  ordinary(root){
    const phone=root.matches('.atc-phone-back');
    const card=root.querySelector('.atc-pn');
    const body=card.querySelector('.atc-pn-body');
    const width=phone?404:card.matches('.narrow')?498:624,x=640-width/2;
    const head=label(card.querySelector('h2'));
    const sub=label(card.querySelector('.atc-pn-sub'));
    this.panel(x,53,width,614,head,phone?label(card.querySelector('.ph-time')):sub,card.querySelector('.atc-pn-close'));
    const back=card.querySelector('.ph-back');
    let y=135;
    if(visible(back)){
      this.button(back,x+20,y,width-40,34,{text:'‹   '+back.title});
      y+=45;
    }
    this.area(body.firstElementChild||body,x+22,y,width-44,648-y,start=>this.content(body,x+22,start,width-44));
  }
}
