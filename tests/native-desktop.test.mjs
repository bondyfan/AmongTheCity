import {test} from 'node:test';
import assert from 'node:assert/strict';
import {listNames,candidates,identify,selectGPU} from '../desktop/native/adapters.mjs';
import {Meter,summarize} from '../desktop/native/benchmark.mjs';
import {EventEmitter} from 'node:events';
import {keyCodes,backdrop} from '../desktop/native/controls.mjs';

const names=['Intel(R) UHD Graphics','Microsoft Basic Render Driver','NVIDIA GeForce RTX 4060 Laptop GPU'];
const message=['Available adapters:',...names.map(n=>" * backend: 'd3d12', name: '"+n+"'"),
  " * backend: 'vulkan', name: 'other'"].join('\n');

test('choose the RTX by its driver name even if Intel appears first',async()=>{
  assert.deepEqual(listNames(message,'d3d12'),names);
  assert.deepEqual(candidates(names,false),[names[2],names[0]]);
  assert.deepEqual(candidates(names,true),[names[1]]);
  const device={};
  const calls=[];
  const binding={create(flags){
    calls.push(flags);
    return {requestAdapter:async opts=>{
      assert.equal(opts.powerPreference,'high-performance');
      if(flags.includes('adapter=__ATC_ENUMERATE__'))throw Error(message.replaceAll('d3d12',process.platform==='win32'?'d3d12':'metal'));
      assert(flags.includes('adapter='+names[2]));
      return {info:{vendor:'nvidia'},requestDevice:async()=>device};
    }};
  }};
  const sel=await selectGPU(binding);
  assert.equal(sel.info.name,names[2]);
  const adapter=await sel.api.requestAdapter({powerPreference:'high-performance'});
  assert.equal(await adapter.requestDevice(),device);
  assert.equal(calls.length,2);
});
test('a failed RTX will not masquerade as an Intel success',async()=>{
  assert.throws(()=>identify('RTX 4060',{vendor:'intel'},false));
  const binding={create(flags){return {requestAdapter:async()=>{
    if(flags.includes('adapter=__ATC_ENUMERATE__'))throw Error(message.replaceAll('d3d12',process.platform==='win32'?'d3d12':'metal'));
    if(flags.includes('adapter='+names[2]))throw Error('device lost');
    return {info:{vendor:'intel'},requestDevice:async()=>({})};
  }}}};
  await assert.rejects(selectGPU(binding),/device lost/);
});
test('software detection ignores misleading isFallbackAdapter=false',()=>{
  const info={vendor:'microsoft',architecture:'warp',isFallbackAdapter:false};
  assert.throws(()=>identify(names[1],info,false));
  assert(identify(names[1],info,true).software);
  assert.deepEqual(candidates(['Intel UHD','AMD Radeon RX 7700 XT'],false),['AMD Radeon RX 7700 XT','Intel UHD']);
});
test('FPS is a rate over presented frames including slow outliers',()=>{
  assert.deepEqual(summarize([10,10,10,970]),{frames:4,seconds:1,fps:4,low:1});
  const m=new Meter();
  m.begin();
  for(let i=0;i<300;i++)assert.equal(m.present(103+i*100),undefined);
  assert.equal(m.fps,10);
  assert.deepEqual(m.present(30103),{frames:300,seconds:30,fps:10,low:10});
  assert.equal(m.left,0);
  assert.equal(m.present(30500),undefined);
  m.begin();m.present(39000);m.present(41000);m.reset();
  assert.equal(m.left,0);
  assert.equal(m.fps,null);
  assert.equal(m.deltas.length,0);
});
test('desktop controls use physical key positions and omit invisible web panels',()=>{
  const keys=keyCodes({W:26,E:8,F:9,F8:65,C:6,ESCAPE:41,M:16,U:24});
  assert.equal(keys.get(24),'KeyU');
  assert.deepEqual([26,8,9,65,6,41,16].map(k=>keys.get(k)),['KeyW','KeyE','KeyF','F8','KeyC','Escape',undefined]);
});

test('a missing named RTX adapter never silently falls back to Intel',async()=>{
  const flags=[];
  const messageForOS=message.replaceAll('d3d12',process.platform==='win32'?'d3d12':'metal');
  const binding={create(opts){
    flags.push(...opts);
    return {requestAdapter:async()=>{
      if(opts.includes('adapter=__ATC_ENUMERATE__'))throw Error(messageForOS);
      return null;
    }};
  }};
  await assert.rejects(selectGPU(binding),/Ovladač nevrátil/);
  assert(!flags.includes('adapter='+names[0]));
});

test('native HUD dismissal checks both ends, letterboxing and pointer cancellation',()=>{
  const win=Object.assign(new EventEmitter(),{width:640,height:540});
  let closed=0;
  const overlay=backdrop(win,()=>true,()=>closed++);
  const outside={button:1,x:400,y:220},inside={button:1,x:80,y:160};
  overlay.mouse(true,inside);overlay.mouse(false,outside);
  overlay.mouse(true,outside);overlay.mouse(false,inside);
  overlay.mouse(true,outside);win.emit('blur');overlay.mouse(false,outside);
  overlay.mouse(true,outside);overlay.mouse(false,{...outside,x:350});
  const first={fingerId:1n,x:.7,y:.5};
  win.emit('fingerDown',first);win.emit('fingerUp',{...first,fingerId:2n});
  win.emit('fingerCancel',first);win.emit('fingerUp',first);
  assert.equal(closed,0);
  overlay.mouse(true,outside);overlay.mouse(false,outside);
  win.emit('fingerDown',first);win.emit('fingerUp',first);
  assert.equal(closed,2);
});
