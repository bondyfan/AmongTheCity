// Cuisine-specific chalkboards. The illustrations also work on the vertical
// ordering totems. The adjacent lightboxes carry a separate word and price-free menu.
export const menus={
  burger:['#552c21','#fbb844','BURGER','HRANOLKY','MENU'],
  chicken:['#a51422','#ffcf73','STRIPS','KŘÍDLA','KUŘE'],
  grill:['#252122','#e98139','ŠPÍZ','STEAK','GRIL'],
  mexican:['#214f40','#ffd14b','TACOS','BURRITO','SALÁT'],
  wok:['#301a1b','#e74c39','WOK','NUDLE','RÝŽE'],
  czech:['#6b271c','#f5cb8d','POLÉVKA','OBĚD','PŘÍLOHY'],
  pho:['#174848','#e7cf8e','PHỞ','BÚN','NEM'],
  indian:['#60233c','#ffa62c','CURRY','NAAN','RÝŽE'],
  sushi:['#241f29','#ef7354','NIGIRI','MAKI','SASHIMI'],
  cafe:['#352725','#f8d4aa','ESPRESSO','LATTE','DORTY'],
};
export function menu(c,fit){
  const [bg,accent,...titles]=menus[fit];
  const rect=(x,y,w,h,k)=>{c.fillStyle=k;c.fillRect(x,y,w,h);};
  const oval=(x,y,w,h,k,r=0)=>{
    c.fillStyle=k;c.beginPath();c.ellipse(x,y,w,h,r,0,2*Math.PI);c.fill();
  };
  const paper='#fff3d9',bread='#f0a64b',red='#d83a21',green='#78ab41',meat='#723621';
  rect(0,0,256,120,bg);rect(0,2,256,4,accent);
  c.font='bold 13px Arial';c.textAlign='center';
  for(let i=0;i<3;i++){
    const x=i*83+45;
    oval(x,67,34,14,'#100f1355');
    if(fit==='burger'){
      oval(x,69,31,7,bread);
      for(const [j,color] of [meat,accent,green,red].entries())rect(x-30,59-j*5,60,7,color);
      oval(x,42,31,13,bread);
      for(let j=-1;j<2;j++)oval(x+j*14,36+j*3,2,1,paper);
    }else if(fit==='chicken'){
      rect(x-22,39,44,39,paper);
      for(let j=-1;j<2;j++){
        rect(x+j*16-3,39,7,39,red);
        oval(x+j*13,34+j*4,9,17,bread,j*.58);
      }
    }else if(fit==='grill'){
      for(let j=-1;j<2;j++){
        rect(x-31,48+17*j,62,3,paper);
        for(let i=-2;i<3;i++)rect(x+11*i-5,43+17*j,10,14,i%2?red:bread);
      }
    }else if(fit==='sushi'){
      for(let j=-1;j<2;j++){
        oval(x+j*21,51+9*j,13,18,paper,.42);
        oval(x+j*21,45+9*j,12,14,i===1?green:accent,.42);
        rect(x+j*21-2,34+9*j,5,28,bg);
      }
    }else if(fit==='cafe'){
      oval(x+18,54,11,11,paper);oval(x+19,54,7,7,bg);
      rect(x-21,41,39,31,paper);oval(x-2,41,20,7,bread);
      oval(x-2,41,12,5,paper);
    }else{
      oval(x,51,33,29,paper);
      oval(x,51,29,24,fit==='indian'?'#dd671e':fit==='pho'?'#bb743f':bread);
      for(let j=0;j<9;j++){
        const a=x+19*Math.sin(3.6*j),b=51+12*Math.cos(7*j);
        oval(a,b,fit==='wok'||fit==='pho'?12:6,fit==='pho'?1.5:5,[green,red,paper,meat][(j+i)%4],j*.6);
      }
      if(fit==='mexican')oval(x,61,29,12,accent,-.18);
    }
    c.fillStyle=paper;c.fillText(titles[i],x,99,76);
    rect(x-22,107,44,2,accent);
  }
}
