// Painted into the city's existing wordmark atlas. Labels are stable keys for
// both worker and main-thread chunks. Coordinates below are in sign space.
export function paintCarre(g,label,ox,oy,w,h) {
  const [,kind,title,sub] = label.split('/');
  const [W,H] = kind==='tam' ? [1100,210] : kind==='street' ? [480,166] :
    kind==='panel' ? [480,320] : kind==='menu' ? [380,500] : kind==='blade' ? [400,460] : [500,180];
  g.save();
  g.setTransform(w/W,0,0,h/H,ox,oy);
  g.beginPath(); g.rect(0,0,W,H); g.clip();
  const gold='#efbb67',ivory='#fff2ca';
  function rect(x,y,a,b,c) { g.fillStyle=c; g.fillRect(x,y,a,b); }
  function text(s,x,y,size,c,font='bold Georgia',width=W*.9) {
    const i=font.lastIndexOf(' ');
    g.font=font.slice(0,i)+' '+size+'px '+font.slice(i+1);
    g.textBaseline='middle'; g.textAlign='center'; g.fillStyle=c;
    g.fillText(s,x,y,width);
  }
  function line(color,weight,...path) {
    g.beginPath();g.moveTo(...path[0]);
    for(const a of path.slice(1)) g.lineTo(...a);
    g.lineWidth=weight;g.strokeStyle=color;g.stroke();
  }
  function frame(bg,c) {
    rect(0,0,W,H,bg);g.strokeStyle=c;g.lineWidth=5;g.strokeRect(10,10,W-20,H-20);
    g.lineWidth=1.5;g.strokeRect(18,18,W-36,H-36);
  }
  function cocktail(x,y) {
    line(gold,6,[x-23,y+36],[x+23,y+36]);
    line(gold,6,[x,y+36],[x,y+1]);
    line(ivory,6,[x-46,y-44],[x,y+2],[x+46,y-44],[x-46,y-44]);
    line('#ef784f',12,[x-21,y-30],[x,y-10],[x+20,y-30],[x-21,y-30]);
    line(ivory,4,[x+4,y-15],[x+24,y-62],[x+48,y-66]);
    g.beginPath();g.arc(x-36,y-44,14,0,2*Math.PI);g.fillStyle='#bad64f';g.fill();
  }
  if(kind==='tam') {
    // Leaf fans, timber grain, inset gold fillet and raised, shaded lettering.
    frame('#301b17',gold);
    for(let i=0;i<60;i++) rect(22,22+Math.sin(79*i)**2*164,1056,1+i%3,'#9b562823');
    for(let side of [-1,1]) {
      g.save();g.translate(side<0?30:1070,178);g.scale(-side,1);
      for(let j=0;j<7;j++) {
        g.save();g.rotate(-1.54+j*.25);g.scale(.76+.3*Math.sin(j/2),1);
        g.beginPath();g.moveTo(0,0);g.bezierCurveTo(49,-27,124,-22,211,0);
        g.bezierCurveTo(162,-2,49,35,0,0);
        g.fillStyle=['#427a47','#789d4b','#345e36'][j%3];g.fill();
        line('#bbce65',2,[0,0],[158,0]);g.restore();
      }
      cocktail(105,-73);g.restore();
    }
    for (const [dy,color] of [[7,'#8e3c19'],[0,'#ffda79']])
      text('TAM-TAM',550,91+dy,144,color,'900 Georgia',677);
    text('B A M B O U',550,166,42,ivory,'bold Arial');
    for(const x of [248,692]) line(gold,3,[x,166],[x+160,166]);
  } else if(kind==='panel') {
    // Illustrated travel prints inside the lounge.
    frame('#172f32',gold);
    const sunset=title==='BORA BORA';
    rect(24,22,432,214,sunset?'#e78242':'#a1be90');
    g.fillStyle='#ffe2a0';g.beginPath();g.arc(sunset?317:175,106,65,0,2*Math.PI);g.fill();
    for(let i=0;i<3;i++) {
      g.fillStyle=['#58724d','#235244','#103337'][i];
      g.beginPath();g.moveTo(24,235);
      for(let x=24;x<=456;x+=8) g.lineTo(x,122+39*i+38*Math.sin(x*.021+3*i)+12*Math.cos(x*.033));
      g.lineTo(456,235);g.fill();
    }
    text(title,240,269,51,ivory,'bold Georgia',400);
  } else if (kind==='street') {
    frame('#143968','#f0f3eb');
    text(title,240,54,41,'#ffffff','bold Arial');
    text(sub,240,106,52,'#ffffff','bold Arial',425);
  } else if (kind==='menu') {
    frame('#182625','#ddceab');
    const exotic=title==='TAM-TAM';
    text(title,190,73,53,gold,'bold Georgia',335);
    text(exotic?'COCKTAILS':'AU VERRE',190,132,34,ivory,'bold Arial');
    line(gold,2,[43,169],[337,169]);
    const drinks=exotic?['Bora Bora','Umtata','Virgin Mojito','Mekong']:['Blonde','Ambrée','Triple','Blanche'];
    drinks.forEach((s,i)=>text(s,190,211+i*49,39,i%2?ivory:'#edbd78','italic Georgia'));
    text('◆   ◆   ◆',190,445,23,gold);
  } else if (kind==='blade') {
    const dark=['#17352f','#7d2525','#1e2539','#f2d89e','#33202a'][Number(sub)];
    const ink=sub==='3'?'#422624':ivory;
    frame(dark,sub==='3'?ink:gold);
    if(title==='TAM-TAM') cocktail(200,137);
    else {
      g.beginPath();g.arc(200,122,68,0,Math.PI*2);g.strokeStyle=ink;g.lineWidth=3;g.stroke();
      text(title[0],200,129,114,ink,'bold italic Georgia');
    }
    text(title,200,263,74,ink,'bold Georgia',345);
    text(title==='TAM-TAM'?'BAMBOU':'L I È G E',200,369,46,ink,'bold Arial');
  } else {
    frame('#33231f',gold);
    text(title,W/2,H*.52,76,ivory,'bold Georgia');
  }
  g.restore();
}
