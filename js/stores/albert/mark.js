// The three overlapping lobes and the six letters are drawn here in a
// 369 x 187 field. Keep the open e, tapered ascenders and left shoulder of r
// even in the small version on a projecting shop sign.
const BLUE = '#0076b9';
export function albertMark(g,x,y,w,h,ink=BLUE) {
  g.save();
  g.translate(x,y);
  g.scale(w/369,h/187);
  const fill=(colour,outline)=>{
    g.fillStyle=colour;
    g.beginPath();
    for(const p of outline) {
      if(p.length===2)g.moveTo(...p);
      else if(p.length===3)g.lineTo(p[0],p[1]);
      else g.bezierCurveTo(...p);
    }
    g.closePath();
    g.fill('evenodd');
  };
  fill('#0076be',[[140,74],[128,44,163,-4,184,1],[202,5,183,31,168,46],[157,59,145,67,140,74]]);
  fill('#75b62a',[[140,74],[133,51,188,1,237,10],[267,16,226,52,198,62],[178,69,150,70,140,74]]);
  fill('#ffda00',[[140,74],[134,56,186,41,231,45],[310,51,308,78,259,86],[213,93,145,89,140,74]]);
  fill(ink,[[7,124],[11,106,0],[36,99,68,99,68,128],[68,179,0],[29,194,0,184,1,160],
    [1,140,21,133,48,132],[49,117,32,118,7,124],
    [48,147],[32,148,21,150,21,159],[21,169,32,171,48,167],[48,147,0]]);
  fill(ink,[[82,77],[103,81,0],[103,184,0],[82,184,0]]);
  fill(ink,[[118,79],[139,83,0],[139,106,0],[182,94,198,121,192,153],
    [187,182,156,194,118,180],[118,79,0],
    [139,122],[139,167,0],[160,174,172,160,172,142],[172,125,162,116,139,122]]);
  fill(ink,[[222,155],[228,171,250,169,264,162],[259,181,0],[221,195,198,178,199,147],
    [200,119,220,101,246,103],[286,105,279,147,222,155],
    [221,140],[243,137,261,116,240,119],[229,120,222,130,221,140]]);
  fill(ink,[[282,105],[301,105,0],[302,113,0],[309,106,315,103,325,104],
    [321,124,0],[314,123,307,125,303,130],[303,184,0],[282,184,0]]);
  fill(ink,[[330,82],[351,78,0],[351,105,0],[369,105,0],[365,122,0],[351,122,0],
    [351,154,0],[351,166,356,168,369,166],[365,183,0],[343,189,330,180,330,159],[330,82,0]]);
  g.restore();
}

export function albertBand(g) {
  g.fillStyle='#fff';g.fillRect(0,0,1024,256);
  albertMark(g,238,9,533,235);
}
export function albertTile(g) {
  g.fillStyle='#fff';g.fillRect(0,0,256,256);
  albertMark(g,18,68,214,119);
}

export function albertHours(g,end) {
  g.fillStyle='#212631';g.fillRect(0,0,1024,256);
  g.fillStyle='#8cc63f';
  for(const x of [0,899])g.fillRect(x,119,125,19);
  g.fillStyle='#ffda44';g.textAlign='center';g.textBaseline='middle';
  g.font='bold 108px Arial, sans-serif';
  g.fillText('každý den 7 – '+end,512,133,732);
}

export function albertPanel(g,variant,drawn,x,y,w,h) {
  if(variant==='lobby') {
    g.setTransform(w/1024,0,0,h/256,x,y);
    g.fillStyle='#fff';g.fillRect(0,0,1024,256);
    if(drawn)albertMark(g,26,27,388,199);
    else {g.fillStyle=BLUE;g.font='bold 108px Arial';g.fillText('Albert',44,163,322);}
    g.fillStyle=BLUE;g.fillRect(448,40,551,176);
    g.fillStyle='#fff';g.font='bold 72px Arial, sans-serif';
    g.textAlign='center';g.textBaseline='middle';
    g.fillText('HYPERMARKET',723,134,510);
  } else if(variant==='portrait') {
    g.setTransform(w/400,0,0,h/256,x,y);
    g.fillStyle='#fff';g.fillRect(0,0,400,256);
    if(drawn)albertMark(g,23,38,354,188);
    else {
      g.fillStyle=BLUE;g.font='bold 108px Arial';g.fillText('Albert',39,164,322);
    }
  } else if(variant==='super' || variant==='hyper') {
    g.setTransform(w/400,0,0,h/144,x,y);
    g.fillStyle='#fff';g.fillRect(0,0,400,144);
    g.fillStyle=BLUE;g.fillRect(23,0,354,104);
    g.textAlign='center';g.textBaseline='middle';
    g.fillStyle='#fff';g.font='bold 48px Arial, sans-serif';
    g.fillText(variant==='hyper'?'HYPERMARKET':'SUPERMARKET',200,56,333);
  } else if(/^open2[012]$/.test(variant)) {
    g.setTransform(w/1024,0,0,h/256,x,y);
    albertHours(g,variant.slice(-2));
  } else if(variant==='hours') {
    g.setTransform(w/205,0,0,h/256,x,y);
    g.fillStyle='#192832';g.fillRect(0,0,205,256);
    if(drawn)albertMark(g,26,20,150,78,'white');
    g.fillStyle='#8cc63f';g.fillRect(0,116,205,6);
    g.fillStyle='white';g.font='bold 32px Arial';g.textAlign='center';g.textBaseline='middle';
    g.fillText('VSTUP',102,163);g.font='bold 20px Arial';g.fillText('KAŽDÝ DEN',102,212);
  } else return false;
  return true;
}
