import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {JSDOM} from 'jsdom';
import {persistentStorage} from './storage.mjs';
import {signIn} from './signin.mjs';
import {blank,makeStore,FREE_SAVE_KEY} from '../../js/savegame.js';
import {accountProxy} from '../../server-city/account-proxy.js';

test('restart reads guest checkpoint and settings but not temporary credentials',t=>{
  const dir=mkdtempSync(join(tmpdir(),'atc-profile-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const open=()=>{
    const w=new JSDOM('',{url:'https://game.local'}).window;
    t.after(()=>w.close());
    persistentStorage(w,dir);
    return w;
  };
  const w=open();
  w.sessionStorage.setItem('test','session-only');
  w.localStorage.setItem('atc-settings',JSON.stringify({preset:'medium',volume:.22}));
  const position={x:-32.6,z:10.1,h:.7};
  const store=makeStore(w.localStorage,FREE_SAVE_KEY);
  assert(store.save({...blank(),look:'1-hg_owen-hg_owen',money:5392,pos:position},1700000000000));
  const next=open();
  const saved=makeStore(next.localStorage,FREE_SAVE_KEY).load();
  assert(saved.ok);
  assert.equal(saved.state.money,5392);
  assert.equal(saved.state.pos.x,position.x);
  assert.equal(saved.state.look,'1-hg_owen-hg_owen');
  assert.equal(JSON.parse(next.localStorage.getItem('atc-settings')).volume,.22);
  assert.equal(next.sessionStorage.getItem('test'),null);
  const file=join(dir,'profile.json');
  assert(!readFileSync(file,'utf8').includes('session-only'));
  writeFileSync(file,'unreadable');
  assert.throws(open);
  assert.equal(readFileSync(file,'utf8'),'unreadable');
});

test('Windows pairing has a local callback, a private verifier and explicit state',async()=>{
  let p,exchanged=false;
  const code='c'.repeat(64)+'.'+'c'.repeat(32);
  await signIn(()=>true,(url,fail)=>{
    const dest=new URL(url);
    assert.equal(dest.origin,'https://amongthecity.pages.dev');
    p=new URLSearchParams(dest.hash.slice(1));
    const base='http://127.0.0.1:'+p.get('port')+'/return?code='+code+'&state=';
    (async()=>{
      assert.equal((await fetch(base+'wrong')).status,400);
      assert(!exchanged);
      assert.equal((await fetch(base+p.get('state'))).status,200);
    })().catch(fail);
  },async(action,token,body)=>{
    assert.equal(action,'exchange');assert.equal(token,code);
    const {verifier}=JSON.parse(body);
    assert(!p.has('verifier'));
    assert.equal(createHash('sha256').update(verifier).digest('hex'),p.get('challenge'));
    exchanged=true;
    return Response.json({session:'a'.repeat(64)+'.'+'b'.repeat(32)});
  });
  assert(exchanged);
});

test('the game web proxy requires authenticated same-origin consent and never offers redemption',async()=>{
  const domain='https://game.local',key='c'.repeat(64)+'.'+'d'.repeat(32);
  async function send(action,origin,cookie){
    const req=new Request(domain+'/account/'+action,{method:'POST',
      headers:{'Content-Type':'application/json',Origin:origin,Cookie:'__Secure-atc='+cookie},body:'{}'});
    return accountProxy(req,action,'https://service.local',{fetch:async r=>{
      assert.equal(r.headers.get('authorization'),'Bearer '+key);
      return Response.json({code:'test',session:'private'});
    }});
  }
  assert.equal((await send('desktop',domain,'')).status,401);
  assert.equal((await send('desktop','https://other.invalid',key)).status,403);
  assert.equal((await send('exchange',domain,key)).status,404);
  const res=await send('desktop',domain,key);
  assert.deepEqual(await res.json(),{code:'test'});
  assert(!res.headers.get('set-cookie'));
});
