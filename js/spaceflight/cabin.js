import * as T from 'three';
import { parts } from './vehicle.js';

const shell=0xd6dce1, trim=0x657584, ink=0x121c27, carbon=0x283342;
function outline(path,w,h,r,y=0) {
  const x=w/2,a=y-h/2,b=y+h/2;
  path.moveTo(-x+r,a); path.lineTo(x-r,a); path.quadraticCurveTo(x,a,x,a+r);
  path.lineTo(x,b-r); path.quadraticCurveTo(x,b,x-r,b);
  path.lineTo(-x+r,b); path.quadraticCurveTo(-x,b,-x,b-r);
  path.lineTo(-x,a+r); path.quadraticCurveTo(-x,a,-x+r,a);
  return path;
}
function frame(p,w,h,r,innerW,innerH,innerR,y,z,c) {
  const panel=outline(new T.Shape(),w,h,r,y);
  panel.holes.push(outline(new T.Path(),innerW,innerH,innerR,y));
  p.add(new T.ExtrudeGeometry(panel,{depth:.035,bevelSegments:3,bevelThickness:.018,bevelSize:.014})
    .translate(0,0,z),c);
}
function seat(p,x,z,accent) {
  const facing=x===0?0:-Math.sign(x)*.25;
  p.box(x,-.4,z,.68,1.3,.16,carbon,0,-.17);
  p.box(x,-.38,z-.1,.54,1.12,.1,trim,0,-.17);
  p.box(x,-.88,z-.34,.64,.18,.7,ink);
  p.box(x,.12,z+.04,.46,.39,.2,ink,facing);
  p.box(x,.09,z-.06,.38,.26,.08,carbon,facing);
  for(let i=0;i<5;i++) p.box(x,.01+.037*i,z-.102,.27,.005,.012,ink,facing);
  for(const s of [-1,1]) {
    if(x!==0) p.box(x+s*.254,.086,z,.08,.28,.31,carbon,s*-.17);
    p.box(x+s*.304,-.38,z-.11,.082,.82,.16,shell,0,-.17);
    p.box(x+s*.33,-.55,z-.45,.11,.08,.51,carbon);
    p.box(x+s*.33,-.544,z-.71,.12,.08,.046,accent);
    p.box(x+s*.129,-.42,z-.225,.086,.78,.035,ink,0,-.17,s*-.15);
    p.box(x+s*.147,-.32,z-.235,.098,.075,.05,accent,0,-.17);
  }
  p.box(x,-.73,z-.29,.155,.14,.045,trim);
}

// Local camera looks down -Z. The actual world is rendered through the
// openings. The shell, controls and adjacent seat stay in the ship frame.
export function cabin(m) {
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(73,1,.028,8);
  const p=parts(scene), lit=parts(scene,true), accent=m.heavy?0xfc9746:0x42c5f3;
  frame(p,3.54,3.18,.5,2.24,1.34,.4,.18,-1.47,shell);
  frame(p,2.52,1.63,.47,2.21,1.32,.37,.18,-1.41,trim);
  frame(p,2.26,1.38,.38,2.10,1.22,.34,.18,-1.35,ink);
  frame(p,2.12,1.24,.34,2.055,1.175,.32,.18,-1.38,0x8297a5);
  for(const s of [-1,1]) {
    p.box(s*1.67,0,.1,.13,2.52,3.36,carbon);
    p.box(s*1.22,1.15,.1,.78,.13,3.33,carbon,0,0,-s*.31);
    for(let i=-1;i<=1;i++) {
      p.box(s*1.54,i*.78,.16,.13,.765,3.25,shell,0,0,s*i*.44);
      p.box(s*1.46,i*.74,.33,.06,.044,3.2,trim,0,0,s*i*.44);
    }
    for(let j=0;j<7;j++) {
      const z=-1.24+j*.44;
      p.box(s*1.02,1.025,z,.18,.22,.038,trim,0,0,s*.68);
      p.box(s*.5,1.18,z,.93,.1,.43,shell,0,0,-s*.06);
      p.box(s*1.39,.12,z,.13,.77,.07,carbon);
      p.box(s*1.39,-.76,z,.096,.93,.068,trim);
      p.box(s*1.345,.24,z,.062,.27,.105,trim);
      p.box(s*1.31,.33,z,.032,.048,.067,accent);
      p.box(s*1.298,.71,z,.1,.23,.08,trim);
      p.box(s*1.02,-1.06,z,.13,.34,.06,trim);
      if(j%2===0) lit.box(s*.74,1.09,z,.09,.04,.32,0xc0eaff);
    }
    for(let j=0;j<12;j++) {
      p.box(s*1.34,.1+j*.029,-1.34,.125,.013,.064,ink);
    }
    for(let i=-3;i<=3;i++) {
      p.add(new T.CylinderGeometry(.017,.017,.024,6).rotateX(Math.PI/2)
        .translate(s*1.17,.18+i*.126,-1.345),ink);
    }
    for(let i=-4;i<=4;i++) p.add(new T.CylinderGeometry(.017,.017,.024,6).rotateX(Math.PI/2)
      .translate(i*.186,.18+s*.731,-1.345),ink);
    p.box(s*.775,-.405,-.945,.08,.51,.094,trim,0,.38);
    p.box(s*.772,-.303,-.9,.05,.22,.087,ink,0,.38);
    lit.box(s*.773,-.212,-.84,.041,.018,.04,accent);
    p.box(s*1.01,-.42,-.75,.31,.23,.52,carbon);
    // Crew handrails and tether points.
    p.box(s*1.24,.49,-.43,.05,.058,.77,accent);
    for(const z of [-.81,-.05]) p.box(s*1.34,.49,z,.24,.055,.05,accent);
    for(let i=0;i<4;i++) {
      p.box(s*1.29,-.46,.14-i*.31,.11,.32,.28,ink);
      p.box(s*1.223,-.46,.14-i*.31,.043,.245,.21,trim);
      lit.box(s*1.197,-.38,.14-i*.31,.014,.028,.08,0x68f7dc);
    }
  }
  p.box(0,-1.21,.2,3.2,.1,3.6,carbon);
  p.box(0,0,1.51,3.44,2.5,.18,shell);
  p.add(new T.TorusGeometry(.61,.084,12,60).translate(0,0,1.36),carbon);
  p.box(0,.01,1.3,.36,.076,.09,accent);
  p.box(0,1.19,0,1,.17,3.35,trim);
  seat(p,0,.49,accent);
  seat(p,.881,.53,accent);
  seat(p,-.881,.53,accent);
  // Raised glass flight deck and physical switches below the three displays.
  const deck=new T.Group();
  deck.position.set(0,-.47,-.927);
  deck.rotation.x=-.37;
  scene.add(deck);
  const panel=parts(deck);
  panel.box(0,0,0,1.485,.498,.14,carbon);
  panel.box(0,0,.07,1.46,.466,.032,ink);
  for(let i=-6;i<=6;i++) {
    panel.box(i*.095,-.214,.114,.072,.036,.048,trim);
    panel.box(i*.095,-.213,.147,.05,.031,.023,i===4?0xec5537:ink);
  }
  panel.finish(); p.finish(); lit.finish();
  scene.add(new T.HemisphereLight(0xebf4ff,0xa9bac8,1.6));
  const key=new T.DirectionalLight(0xddedff,1.5);
  key.position.set(1,1,-1.5); scene.add(key);
  const consoleLight=new T.PointLight(accent,.3,2);
  consoleLight.position.set(0,-.1,-.77);scene.add(consoleLight);
  const canvas=document.createElement('canvas'),g=canvas.getContext('2d');
  canvas.width=1440; canvas.height=384;
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  const lcd=new T.Mesh(new T.PlaneGeometry(1.42,.372),new T.MeshBasicMaterial({map,toneMapped:false}));
  lcd.position.set(0,.025,.094);
  deck.add(lcd);
  let stamp='';
  function update(f) {
    const now=Math.floor(f.t*6)+'/'+f.phase;
    if(stamp===now) return;
    stamp=now;
    g.fillStyle='#061220';g.fillRect(0,0,1440,384);
    function label(text,x,y,size,color='#edf9ff') {
      g.font='600 '+size+'px monospace';
      g.fillStyle=color;g.fillText(text,x,y,465-x%480);
    }
    for(let i=0;i<3;i++) {
      const left=i*480;
      g.lineWidth=3;g.strokeStyle='#334a5f';g.strokeRect(left+10,9,459,365);
      g.fillStyle='#143047';g.fillRect(left+12,12,455,56);
      label(['01   DRAGON    /    ECLSS','02    ASCENT    /    NAV','03   '+m.name.toUpperCase()+'   /   '+m.pad][i],left+28,49,26,m.color);
    }
    for(const [i,t] of ['O₂    21.0 %','P     101 kPa','T     22.1 °C'].entries()) {
      label(t,42,138+i*89,36);
      for(let j=0;j<27;j++) {
        g.fillStyle=j<22-i*3?'#49dcbb':'#223848';g.fillRect(43+j*14,154+i*89,10,9);
      }
    }
    g.strokeStyle='#284158';g.lineWidth=2;
    for(let i=0;i<8;i++) {
      g.beginPath();g.moveTo(530+i*50,90);g.lineTo(530+i*50,290);g.stroke();
      g.beginPath();g.moveTo(530,90+i*28);g.lineTo(880,90+i*28);g.stroke();
    }
    g.beginPath();g.moveTo(530,285);g.bezierCurveTo(608,279,738,98,885,98);
    g.strokeStyle=m.color;g.lineWidth=5;g.stroke();
    const u=Math.min(1,Math.max(0,f.t/m.orbit));
    g.fillStyle='white';g.beginPath();g.arc(530+355*u,285-187*u*u*(3-2*u),11,0,2*Math.PI);g.fill();
    label(f.orbit?'ORBIT   /   COAST':'AUTO   /   GUIDANCE',532,343,31);
    label((f.h/1000).toFixed(2)+' km',1007,167,59);
    label(f.phase==='seat'?'PŘIPRAVENO':f.event.toUpperCase(),1009,231,23,m.color);
    label(f.phase==='seat'?'ARMED    •    GO':('T'+(f.t<0?'−':'+')+Math.abs(f.t).toFixed(1)),1008,324,45);
    map.needsUpdate=true;
    key.intensity=1.5-.94*Math.min(1,f.h/76000);
  }
  return {scene,camera,update};
}
