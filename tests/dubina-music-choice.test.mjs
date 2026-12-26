import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// Run both Vite environments with no recording, audio device or network.
const hooks=registerHooks({
  load(url,context,next) {
    if (url.endsWith('/race/speed.js')) return {format:'module',shortCircuit:true,
      source:'export function preloadSpeed() { return window.loadTrack(); }'};
    const result=next(url,context);
    if (!url.includes('/race/music-choice.js?')) return result;
    return {...result,source:`import.meta.env={DEV:${url.endsWith('?dev')}};\n${result.source}`};
  },
});
const published=await import('../js/race/music-choice.js?public');
const local=await import('../js/race/music-choice.js?dev');
hooks.deregister();

function element(textContent,click) {
  return {
    textContent,click,style:{},children:[],
    append(child) { this.children.push(child); child.parent=this; },
    prepend(child) { this.children.unshift(child); child.parent=this; },
    remove() { this.parent.children=this.parent.children.filter(c=>c!==this); },
    setAttribute(key,value) { this[key]=value; },
  };
}
function picker(t,env) {
  const pending=Promise.withResolvers();
  const track={bytes:pending.promise,cancel:t.mock.fn(),decode:t.mock.fn(async ()=>({drop:20.857729}))};
  const load=t.mock.fn(()=>track);
  globalThis.document={createElement:()=>element()};
  globalThis.window={loadTrack:load};
  const music=env.musicChoice(element);
  t.after(()=>{delete globalThis.window; delete globalThis.document;});
  const invitation=env.musicAt(music.root);
  const choices=()=>music.root.children.map(b=>[b.textContent,b['aria-pressed']]);
  return {music,invitation,choices,load,track,ready:pending.resolve};
}

test('Published race and invitations choose radio synchronously without a private request',t=>{
  const {music,invitation,choices,load}=picker(t,published);
  assert.deepEqual(choices(),[['Autorádio','true']]);
  assert.equal(music.prepare(),null);
  assert.equal(invitation.prepare(),null);
  assert.equal(load.mock.calls.length,0);
  music.close();
  assert.equal(published.musicAt(music.root),undefined);
});

test('Local invitation shares Speed, radio choice during loading and a single decode on retry',async t=>{
  const {music,invitation,choices,load,track,ready}=picker(t,local);
  const [speed,radio]=music.root.children;
  assert.deepEqual(choices(),[['Speed','true'],['Autorádio','false']]);
  radio.click();
  ready(true);
  await track.bytes;
  assert.deepEqual(choices(),[['Speed','false'],['Autorádio','true']]);
  assert.equal(invitation.prepare(),null);
  speed.click();
  const result=invitation.prepare();
  assert.equal(music.prepare(),result);
  assert.equal((await result).drop,20.857729);
  assert.equal(load.mock.calls.length,1);
  assert.equal(track.decode.mock.calls.length,1);
  music.close();
  assert.equal(track.cancel.mock.calls.length,0);
});

test('Missing file or failed decode leaves only radio for the next local attempt',async t=>{
  const {music,invitation,choices,track,ready}=picker(t,local);
  ready(null);
  await track.bytes;
  assert.deepEqual(choices(),[['Autorádio','true']]);
  assert.equal(invitation.prepare(),null);
  assert.equal(track.decode.mock.calls.length,0);
  music.close();
  assert.equal(track.cancel.mock.calls.length,1);
  const retry=picker(t,local);
  retry.ready(true);
  retry.track.decode.mock.mockImplementation(async ()=>null);
  assert.equal(await retry.music.prepare(),null);
  assert.deepEqual(retry.choices(),[['Autorádio','true']]);
  assert.equal(retry.invitation.prepare(),null);
  retry.music.close();
});
