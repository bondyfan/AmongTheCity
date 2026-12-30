import { group, ease } from './studio.js';

// The picture is built once on the face of the set. Only the players,
// puck and score move. No video decoder or texture uploads during the pan.
export function television(art, room) {
  const tv=group(room,'Television',.64,-.145,.765);
  tv.rotation.y=-2.21;
  const black=0x10131f, red=0xd60d28, blue=0x14366a;
  art.batch(tv,'Bezel and stand',({box,dot})=>{
    box(black,[0,0,-.021],[1.038,.596,.042]);
    box(0x282e35,[0,0,-.05],[.79,.38,.04]);
    box(0x45495a,[0,-.291,.001],[1.03,.005,.003]);
    dot(0x9fe5fa,[.448,-.289,.005],[.003,.002,.003]);
    for(const s of [-1,1]) {
      box(black,[.353*s,-.33,0],[.022,.114,.03],[0,0,.61*s]);
      box(black,[.376*s,-.375,0],[.031,.012,.16]);
    }
    box(0x825239,[0,-.4,-.052],[1.04,.04,.356]);
    box(0x2d2330,[0,-.81,-.052],[1,.79,.33]);
    for(const s of [-1,1]) {
      box(0x664334,[.25*s,-.8,.12],[.494,.73,.02]);
      box(0xac947d,[.048*s,-.49,.136],[.053,.009,.014]);
    }
  });
  const ice=art.batch(tv,'Ice rink',({box,ring,dot})=>{
    const bar=(c,x,y,w,h,z=.003)=>box(c,[x,y,z],[w,h,.001]);
    bar(0xcfe8ff,0,0,1,.562,.001);
    bar(0x233555,0,.206,1,.15);
    for(let i=0;i<94;i++) {
      const x=.484*Math.sin(8.61*i);
      dot([0xdb3025,0xa7becc,0x243b51,0x557198][i%4],[x,.196+.046*Math.cos(i*13.8),.004],[.011,.016,.001]);
    }
    bar(0xfaf7ef,0,.135,1,.073,.006);
    bar(0xf59520,0,.098,1,.013,.008);
    bar(blue,-.26,-.091,.011,.365);
    bar(red,.38,-.091,.006,.367);
    for(const y of [-.194,.012]) {
      ring(0xd34f5b,[.109,y,.004],.079,.004,[0,0,0],0,24);
      dot(red,[.109,y,.005],[.011,.009,.002]);
    }
    bar(0x7fa8de,.341,-.081,.1,.132,.006);
    bar(red,.393,-.068,.011,.097,.012);
    bar(red,.413,-.019,.05,.009,.012);
    bar(red,.438,-.068,.007,.097,.012);
    bar(0x081630,-.271,.232,.419,.072,.013);
    bar(red,-.425,.233,.093,.05,.015);
    bar(blue,-.218,.233,.093,.05,.015);
    for(const x of [-.336,-.133]) {
      bar(0xffffff,x+.011,.232,.007,.041,.016);
      bar(0xffffff,x-.011,.232,.007,.041,.016);
      for(const y of [.252,.212]) bar(0xffffff,x,y,.026,.007,.016);
    }
  });
  ice.material=art.paint({vertexColors:true});
  // Keep the puck and jerseys against the glass even when the camera
  // looks along it. A thick miniature would stick out past the bezel.
  const picture=group(tv,'Broadcast',0,0,.002);
  picture.scale.z=.049;
  picture.add(ice);
  // Home tally turns from 0 to 1 as the puck crosses the goal line.
  const goal=art.batch(picture,'Home goal',({box})=>{
    box(0x081630,[-.336,.232,.021],[.055,.052,.001]);
    box(0xffffff,[-.336,.232,.023],[.01,.047,.001]);
    box(0xff3d25,[.417,.003,.021],[.044,.022,.001]);
  });
  const players=[red,blue,red,blue,blue].map((jersey,i)=>art.batch(picture,'On ice',({box,dot})=>{
    dot(0x70849c,[0,-.042,0],[.041,.009,.001]);
    for(const s of [-1,1]) {
      box(black,[s*.012,-.025,.002],[.012,.045,.002],[0,0,.41*s]);
      box(0xffffff,[s*.015,-.029,.004],[.013,.009,.001]);
    }
    box(jersey,[0,.009,.005],[.047,.042,.004],[0,0,i===4 ? 0 : -.24]);
    box(0xffffef,[0,0,.008],[.048,.008,.001]);
    dot(jersey===blue?0xfefefa:0x9b1020,[.007,.043,.005],[.016,.016,.003]);
    box(black,[.029,-.006,.009],[.005,.091,.002],[0,0,.65]);
    box(black,[.064,-.042,.009],[.024,.006,.002]);
  }));
  const puck=art.batch(picture,'Puck',({dot})=>dot(black,[0,0,0],[.012,.007,.002]));
  const jerseys=art.paint({vertexColors:true,color:0xffffff});
  jerseys.color.setScalar(2.5);
  for(const part of [...players,goal]) part.material=jerseys;
  return t=>{
    const shot=ease(t,.93,1.14);
    const rush=ease(t,-.58,1.41);
    const save=ease(t,.88,1.19);
    const cheer=ease(t,1.25,1.7);
    players[0].position.set(-.42+.515*rush,-.084+.065*rush,.036);
    players[1].position.set(-.115+.307*rush,-.176+.072*rush,.048);
    players[2].position.set(-.462+.367*rush,.063-.03*rush,.023);
    players[3].position.set(-.419+.398*rush,-.221+.031*rush,.062);
    players[4].position.set(.335-.03*save,-.044-.06*save,.076);
    players[4].rotation.z=-.98*save;
    players[0].rotation.z=.51*cheer;
    puck.position.set((players[0].position.x+.068)*(1-shot)+.411*shot,
      players[0].position.y-.04+.026*shot,.09);
    goal.visible=t>=1.15;
    const glow=.87+.085*Math.sin(13*t)+.06*Math.sin(22*t)+.32*save-.22*cheer;
    ice.material.color.setRGB(3.92*glow,4.2*glow,4.85*glow);
    return glow;
  };
}
