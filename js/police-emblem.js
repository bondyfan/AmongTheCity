// Small embroidered and painted marks share the same quartered shield.
// Simplified heraldic silhouettes for the few pixels available in game.
function polygon(g, points, fill) {
  g.beginPath();
  points.forEach(([x,y],i) => i ? g.lineTo(x,y) : g.moveTo(x,y));
  g.closePath();
  g.fillStyle = fill;
  g.fill();
}

export function shield(g, x, y, width) {
  g.save();
  g.translate(x,y);
  g.scale(width/100,width/100);
  g.beginPath();
  g.moveTo(-50,-54); g.lineTo(50,-54); g.lineTo(50,14);
  g.quadraticCurveTo(48,48,0,56); g.quadraticCurveTo(-48,48,-50,14);
  g.closePath();
  g.lineWidth = 6;
  g.strokeStyle = '#e5e2c8';
  g.stroke();
  g.clip();
  g.fillStyle = '#b92032'; g.fillRect(-50,-54,100,112);
  g.fillStyle = '#23509b'; g.fillRect(0,-54,50,54);
  g.fillStyle = '#edbe43'; g.fillRect(-50,0,50,54);
  for (const [cx,cy] of [[-25,-27],[23,23]]) {
    g.save(); g.translate(cx,cy);
    polygon(g,[[-17,-15],[-7,-18],[-3,-13],[-5,-9],[4,-2],[9,9],[17,14],[14,20],[5,15],[-2,7],[-8,17],[-17,17],[-15,12],[-10,11],[-8,4],[-14,3],[-19,6],[-20,1],[-13,-4],[-7,-3],[-9,-10],[-15,-10]],'#f7f5ea');
    g.lineWidth=3; g.strokeStyle='#f7f5ea';
    for (const d of [0,6]) {
      g.beginPath(); g.moveTo(6,7); g.bezierCurveTo(29,-19,0,-10,12+d,-20); g.stroke();
    }
    polygon(g,[[-12,-18],[-14,-23],[-9,-20],[-6,-24],[-3,-20],[0,-23],[-2,-17]],'#f3c653');
    g.restore();
  }
  for(const [cx,cy,light] of [[25,-27,true],[-24,22,false]]){
    g.save(); g.translate(cx,cy);
    const color=light?'#f4f3e8':'#1a1e22';
    for (const s of [1,-1]) {
      g.save(); g.scale(s,1);
      polygon(g,[[1,-6],[13,-16],[21,-16],[16,-9],[20,-10],[17,-3],[20,-5],[18,10],[11,4],[12,10],[2,5]],color);
      g.restore();
    }
    polygon(g,[[-9,-15],[0,-18],[5,-13],[4,9],[12,17],[-11,17],[-4,8],[-4,-12]],color);
    if(light){
      g.fillStyle='#be2735';
      for(let j=0;j<4;j++)for(let i=0;i<5;i++)if((i+j)%2===0)g.fillRect(i*6-15,j*6-10,5,5);
    }
    g.restore();
  }
  g.restore();
}

export function bonnetStar(g,x,y,r) {
  g.save();
  g.translate(x,y); g.scale(r/100,r/100);
  const circle=(size,color)=>{g.beginPath();g.arc(0,0,size,0,2*Math.PI);g.fillStyle=color;g.fill();};
  circle(100,'#172330'); circle(98,'#dde3e5');
  for(let i=0;i<16;i++){
    polygon(g,[[-11,-49],[0,i%2?-77:-96],[11,-49]],'#344554');
    polygon(g,[[0,-49],[0,i%2?-77:-96],[10,-49]],'#9baab3');
    g.rotate(Math.PI/8);
  }
  circle(61,'#f1f1eb'); circle(58,'#263847');
  g.font='bold 11px Arial'; g.fillStyle='#fff'; g.textAlign='center';
  const word='POLICIE ČESKÉ REPUBLIKY';
  for(let i=0;i<word.length;i++){
    g.save();g.rotate((i-(word.length-1)/2)*.171);g.fillText(word[i],0,-46);g.restore();
  }
  shield(g,0,1,57);
  g.restore();
}
