import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {photos} from '../../desktop/native/host.mjs';

export async function check({win,sdl,game,display,hud,state,meter,selected,activate}){
  const {a,graphics,host}=game;
  const gpu=graphics.backend;
  async function frame(){
    while(!game.frame())await wait(5);
    assert.equal(a.graphicsApi,'webgpu');
    assert.equal(gpu.device,selected.device);
    assert.equal(gpu.canvas.width,display.scene.width);
    assert.equal(gpu.canvas.height,display.scene.height);
    console.log('Submitted WebGPU frame',display.serial);
    await selected.device.queue.onSubmittedWorkDone();
  }
  await frame();
  console.log('Native API verified:',a.graphicsApi,gpu.label,display.mode);
  const {peopleStats}=await import('../../js/characters/peopleload.js');
  const people=peopleStats();
  assert(people.state==='ready'&&!people.failed.length);
  const grass=a.scene.userData.grass;
  for(let i=0;i<650;i++){
    a.stepGame(1/60,1/60);
    if(i>60&&!document.getElementById('enter-overlay')&&grass.ready&&photos.loaded+photos.failed===photos.requested)break;
    await wait(1);
  }
  assert(!document.getElementById('enter-overlay'));
  activate();
  await frame();
  await frame();
  assert(groundCount()>0);
  function groundCount(){return gpu.draws.opaque.filter(d=>d.material.userData.photoAt).length;}
  assert(grass.ready&&grass.turf>0&&grass.tuft>0&&a.world.built.size>100);
  assert(a.trees.canopyPatch()?.count>0&&a.traffic.cars.size>0);
  assert(gpu.post.data[74]>0&&gpu.frame[371]>0&&gpu.frame[390]>0);
  const draws=gpu.draws.opaque.filter(d=>d.material.userData.grassFade).map(d=>d.count);
  assert.deepEqual(draws.sort((a,b)=>a-b),[grass.turf,grass.tuft].sort((a,b)=>a-b));
  assert(gpu.crowns.group&&gpu.draws.opaque.some(d=>d.crown));
  assert(gpu.draws.opaque.some(d=>d.kind===12||d.kind===13));
  assert(gpu.draws.casters.length>5&&display.uploads>0);
  console.log('Scene',people.avatars,a.world.built.size,draws,photos,'traffic',a.traffic.cars.size);
  hud.paint(a,state,meter);
  await display.present(true);
  await display.save((process.env.ATC_OUTPUT||'.')+'/Pardubice.png');
  function key(name,down=true){
    win.emit(down?'keyDown':'keyUp',{scancode:sdl.keyboard.SCANCODE[name],key:name.toLowerCase(),repeat:false});
    if(host.errors.length)throw host.errors[0];
  }
  function tap(name){key(name);key(name,false);}
  const steps=count=>{for(let i=0;i<count;i++)a.stepGame(1/60,1/60);};
  tap('ESCAPE');assert(state.paused);tap('ESCAPE');assert(!state.paused);
  tap('F8');assert.equal(meter.left,30);
  const car=[...a.vehicles.cars].sort((c,d)=>Math.hypot(c.x-a.player.pos.x,c.z-a.player.pos.z)-Math.hypot(d.x-a.player.pos.x,d.z-a.player.pos.z))[0];
  console.log('At station',a.player.pos.x,a.player.pos.z,car?.kind,car?.x,car?.z,car?.owned,document.getElementById('action-hint').textContent);
  tap('E');
  steps(182);
  console.log('Boarded',a.game.car?.kind,a.game.car?.ignition,document.getElementById('action-hint').textContent);
  assert(a.game.car,'Board the starting car with E');
  if(a.game.car){
    if(a.game.car.ignition==='off')tap('F');
    await wait(1250);steps(110);
    console.log('Ignition',a.game.car.ignition);assert.equal(a.game.car.ignition,'running');
  }
  const {x,z}=a.player.pos;
  key('W');assert(a.input.keys.has('KeyW'));steps(100);key('W',false);
  assert(!a.input.keys.has('KeyW'));
  const distance=Math.hypot(a.player.pos.x-x,a.player.pos.z-z);
  console.log('Travelled',distance,a.game.car?.speed);
  assert(distance>.1);
  tap('C');
  await frame();
  hud.paint(a,state,meter);
  await display.present(true);
  await display.save((process.env.ATC_OUTPUT||'.')+'/Ride.png');
  assert.deepEqual(host.errors,[]);
  console.log('Native play check passed');
}
