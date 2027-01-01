import {Forms} from './ui-forms.mjs';
import {visible,label,soft,white,accent,line} from './ui-canvas.mjs';

export class Characters extends Forms {
  tile(b,x,y,w,h,caption=true){
    const source=b.style.backgroundImage;
    const url=source.match(/data:image\/[^;]+;base64,[A-Za-z0-9+/=]+/)?.[0];
    const image=url?this.image(url):null;
    const over=caption&&this.hit(b,x,y,w,h);
    const chosen=b.getAttribute('aria-pressed')==='true';
    const g=this.g;
    this.box(x,y,w,h,over?'#374d65':'#24354a',7);
    if(image){
      g.save();g.clip();
      // Fit the whole face above the caption, including the chin and hair.
      const photoHeight=caption?h-20:h;
      const scale=Math.min(w/image.width,photoHeight/image.height);
      const width=image.width*scale,height=image.height*scale;
      g.drawImage(image,x+(w-width)/2,y+(photoHeight-height)/2,width,height);
      g.restore();
    }
    if(caption){
      this.box(x,y+h-20,w,20,'#08101de6',4);
      this.text(label(b),x+w/2,y+h-10,12,chosen?accent:white,650,w-6,'center');
    }
    const edge=chosen?accent:over?'#ffe2c9':line;
    this.box(x,y,w,h,null,7,edge);
    if(chosen)this.box(x+1,y+1,w-2,h-2,null,6,edge);
  }
  draft(root,x,y,w){
    for(const node of root.children){
      if(!visible(node))continue;
      const buttons=node.querySelectorAll('button');
      if(node.matches('.atc-face-nav'))continue;
      if(node.matches('.atc-cr-step')){
        this.text(label(node.firstElementChild),x,y+15,19,white,780,w-60);
        this.text(label(node.lastElementChild),x+w,y+15,14,accent,700,58,'right');
        y+=40;
      }else if(node.matches('.atc-face-group')){
        this.text(label(node),x,y+18,16,accent,730,w);
        y+=36;
      }else if(node.matches('.fp-tabs')){
        for(const b of buttons){
          const chosen=b.getAttribute('aria-pressed')==='true';
          this.button(b,x,y,w,60,{text:''});
          this.text(label(b.firstElementChild),x+12,y+18,18,chosen?accent:white,750,w-170);
          this.text(label(b.querySelector('span')),x+w-12,y+18,14,soft,600,150,'right');
          this.text(label(b.lastElementChild),x+12,y+42,14,soft,550,w-24);
          y+=68;
        }
      }else if(node.matches('.atc-age,.atc-measures > label')){
        const input=node.querySelector('input[type=range]');
        if(input)y=this.field(input,x,y,w,input.getAttribute('aria-label'));
      }else if(node.matches('.fp-name')){
        y=this.field(node.querySelector('input'),x,y,w,label(node));
      }else if(node.matches('p.fp-details')){
        y=this.paragraph(label(node),x,y,w,14)+6;
      }else if(node.matches('.fp-fields,.atc-cr-list,.fp-details,.atc-face,.atc-face-list')){
        y=this.draft(node,x,y,w);
      }else if(node.matches('.fp-stats')){
        for(const [i,row] of [...node.children].entries()){
          this.text(label(row.firstElementChild),x+i*w/2,y+22,14,soft);
          this.text(label(row.lastElementChild),x+i*w/2,y+50,21,white,700,w/2-8);
        }
        y+=84;
      }else if(node.matches('.atc-cr-pager')){
        this.button(buttons[0],x,y,87,32,{size:21});
        this.button(buttons[1],x+w-87,y,87,32,{size:21});
        this.text(label(node.querySelector('span')),x+w/2,y+16,15,soft,700,110,'center');
        y+=39;
      }else if(node.matches('.atc-cr-faces')){
        const step=(w+6)/5;
        const height=128;
        for(const [i,b] of buttons.entries())this.tile(b,x+i%5*step,y+Math.floor(i/5)*height,step-6,height-6);
        y+=Math.ceil(buttons.length/5)*height+2;
      }else if(node.matches('.atc-cr-detail')){
        this.text(label(node.querySelector('strong')),x,y+10,18,'#ffb37b',780,w-108);
        this.text(label(node.querySelector('span')),x,y+31,13,soft,500,w-108);
        if(buttons.length){
          const b=buttons[0];
          this.button(b,x+w-104,y,104,40,{text:''});
          this.tile(b.firstElementChild,x+w-101,y+2,32,36,false);
          this.text(label(b),x+w-61,y+20,14,white,700,57);
        }
        y+=48;
      }else if(node.matches('.fp-field,.atc-cr-line')){
        this.text(label(node.firstElementChild),x,y+17,15,soft,600,108);
        this.buttons(buttons,x+120,y,w-120,34);
        y+=41;
      }else if(node.matches('.atc-face-row')){
        const input=node.querySelector('input');
        if(input){
          this.text(input.getAttribute('aria-label'),x,y+17,14,soft,600,141);
          this.slider(input,x+158,y,w-300);
          this.text(label(node.querySelector('output')),x+w-122,y+17,14,white,700,27,'center');
          this.button(buttons[0],x+w-101,y,101,34,{size:13});
          y+=40;
        }else y=this.buttons(buttons,x,y,w,34);
      }else if(node.matches('.fp-rules')){
        this.check(node.querySelector('input'),x,y,w,label(node));y+=39;
      }else if(node.matches('select'))y=this.field(node,x,y,w);
      else if(node.matches('button')){
        this.button(node,x,y,w,34,{fg:'#ffbb88',size:14});
        y+=40;
      }else y=this.paragraph(label(node),x,y,w,13)+6;
    }
    return y;
  }
  character(root){
    const find=q=>root.querySelector(q);
    const standalone=root.id==='atc-creator';
    const close=find('.atc-pn-close')||find('.atc-cr-modal .atc-cr-foot .atc-cr-quiet:not(.atc-cr-random)');
    this.panel(144,26,992,668,label(find('h2')),label(find('.atc-pn-sub')),close);
    const canvas=find('canvas');
    const g=this.g;
    const gradient=g.createRadialGradient(342,288,10,342,288,458);
    gradient.addColorStop(0,'#556471');gradient.addColorStop(.59,'#283645');gradient.addColorStop(1,'#111b29');
    this.box(145,86,470,607,gradient,10);
    g.save();g.translate(380,621);g.scale(1,.125);
    const shadow=g.createRadialGradient(0,0,0,0,0,132);
    shadow.addColorStop(0,'#060d18b3');shadow.addColorStop(1,'#060d1800');
    g.fillStyle=shadow;g.fillRect(-132,-132,264,264);g.restore();
    const image=canvas&&this.portrait(canvas);
    if(image){
      g.drawImage(image,145,113,470,540);
      this.hit(canvas,145,113,470,540,null,{canvas:true});
    }else this.text(label(find('.fp-status'))||'Načítám náhled…',380,375,16,soft,600,420,'center');
    this.button(find('.fp-view,.atc-cr-view'),161,102,134,37,{fill:'#101b29dd',size:14});
    this.text(label(find('.fp-stage small,.atc-cr-hint,.fit-view small')),380,668,13,soft,600,415,'center');
    if(find('.fit-tabs'))return this.closet(root,636,100,475);
    const owner=find('.fp-scroll,.atc-cr-list');
    const x=636,w=475;
    if(!owner)return;
    const actions=find('.fp-actions,.atc-cr-foot');
    const confirm=actions?.querySelector('p');
    const second=actions?.querySelector('.fp-link');
    const top=second?(confirm?506:565):618;
    const scrollKey=owner.querySelector('.atc-face')||owner.querySelector('.fp-tabs [aria-pressed=true]')||owner;
    this.area(scrollKey,x,100,w,top-108,start=>this.draft(owner,x,start,w));
    this.box(615,top,520,1,line,0);
    let y=top+12;
    if(confirm)y=this.paragraph(label(confirm),x,y,w,14)+6;
    if(standalone){
      this.buttons(actions.querySelectorAll('button'),x,y,w,49);
    }else if(actions.querySelector('.fp-back')){
      const back=actions.querySelector('.fp-back');
      const dice=actions.querySelector('.fp-random:not([hidden])');
      const width=dice?285:110;
      this.button(back,x,y,100,49);
      if(dice)this.button(dice,x+110,y,175,49,{size:15});
      this.button(actions.querySelector('.fp-go'),x+width+10,y,w-width-10,49,{primary:true,size:17});
    }else{
      const primary=actions.querySelector('.fp-go');
      this.button(primary,x,y,w,49,{primary:true,size:17});
      if(second)this.button(second,x,y+55,w,40,{fg:'#ffbb88'});
    }
  }
  closet(root,x,y,w){
    const find=s=>root.querySelector(s);
    y=this.buttons(find('.fit-tabs').children,x,y,w,42);
    y+=12;
    const list=find('.fit-list');
    this.area(list,x,y,w,286,top=>{
      for(const row of list.children){
        this.button(row,x,top,w,55,{text:''});
        this.box(x+15,top+15,25,25,row.querySelector('i')?.style.background||line,12,line);
        this.text(label(row.querySelector('span')),x+53,top+27,16,white,650,w-193);
        this.text(label(row.querySelector('small')),x+w-15,top+27,14,soft,600,122,'right');
        top+=62;
      }
      return top;
    });
    y+=303;
    this.text(label(find('.fit-status')),x,y+20,17,accent,700,w);
    const buy=find('.fit-buy');
    this.button(buy,x,y+48,w,50,{primary:!buy.disabled,size:17});
    this.paragraph(label(find('.fit-foot')),x,y+117,w,14);
    if(find('.bt-turn'))this.buttons(find('.bt-turn').children,x,y+132,w,38);
  }
  shop(veil){
    const card=veil.querySelector('.bt-card');
    if(!Object.hasOwn(card,'offsetWidth'))Object.defineProperty(card,'offsetWidth',{value:524});
    this.card={x:736,y:32,w:524,h:656};
    this.box(736,32,524,656,'#0d141ef8',12,line);
    this.text(label(card.querySelector('header b')),757,65,21,white,750,255);
    this.text(label(card.querySelector('header span')),1193,65,16,accent,650,166,'right');
    this.button(card.querySelector('.bt-close'),1205,45,38,38,{size:21});
    this.closet(card,759,99,478);
  }
}
