// Run under atc-heavy with --test --test-concurrency=1. The local Worker
// verifies throwaway identities. There is only one renderer in this test.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPair,SignJWT,exportJWK} from 'jose';
import {startWorker,client,sleep} from './helpers.js';
import {SERVER_URL} from '../../../server-config.js';
import {join} from 'node:path';

test('native player enters the shared world with a second connected player',async t=>{
  const keys=await generateKeyPair('RS256');
  const audience='atc-test.apps.googleusercontent.com';
  const w=await startWorker({GOOGLE_CLIENT_ID:audience,LOCAL_OAUTH_JWK:JSON.stringify(await exportJWK(keys.publicKey)),
    ADDITIONAL_DEV_ACCOUNT_EMAILS:'one@gmail.com,two@gmail.com',
    HEALTH_TTL_MS:'0',UPGRADES_PER_MIN:'1000'});
  t.after(()=>w.stop());
  const localFetch=globalThis.fetch;
  async function rpc(action,secret,data={}){
    const r=await localFetch(w.base+'/account/'+action,{method:'POST',
      headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},body:JSON.stringify(data)});
    assert.equal(r.status,200,action);
    return r.json();
  }
  async function player(id){
    const jwt=await new SignJWT({sub:id,email_verified:true,email:id+'@gmail.com',aud:audience,
      iss:'https://accounts.google.com',exp:Math.floor(Date.now()/1000)+600})
      .setProtectedHeader({alg:'RS256'}).setIssuedAt().sign(keys.privateKey);
    const user=await rpc('login',jwt);
    await rpc('character',user.session,{name:id,look:'1-hg_owen-hg_owen'});
    return user;
  }
  const me=await player('One'),other=await player('Two');
  const {ticket}=await rpc('join',other.session,{world:'relaxed',version:1,adminEnabled:true});
  const peer=client(w.base.replace('http:','ws:')+'/ws?world=relaxed',{protocols:['atc-v2',ticket]});
  t.after(()=>peer.ws.close());
  await peer.hello(other.uid);
  assert.equal((await peer.wait(m=>m.t==='welcome')).uid,other.uid);
  const oldSocket=globalThis.WebSocket;
  globalThis.fetch=(url,options)=>{
    if(String(url).startsWith(SERVER_URL+'/'))return localFetch(w.base+String(url).slice(SERVER_URL.length),options);
    if(String(url).startsWith('https://ags.cuzk.gov.cz'))return Promise.resolve(new Response(null,{status:404}));
    assert.match(String(url),/^(blob:|data:|http:\/\/127\.0\.0\.1:)/);
    return localFetch(url,options);
  };
  globalThis.WebSocket=class extends oldSocket{
    constructor(url,protocols){
      const remote=SERVER_URL.replace('https:','wss:');
      assert(String(url).startsWith(remote+'/'));
      super(w.base.replace('http:','ws:')+String(url).slice(remote.length),protocols);
    }
  };
  const {play}=await import('../../../desktop/native/play.mjs');
  const {signIn}=await import('../../../desktop/native/signin.mjs');
  let step=0;
  const start=performance.now();
  await play({
    async menu({ui,display,selected}){
      assert.equal(display.device,selected.device);
      if(performance.now()-start>60000)throw Error('Lobby timeout at '+step+' '+document.querySelector('.mp-note')?.textContent);
      if(step===0&&!document.querySelector('.atc-multi')?.disabled){
        const {nativeDisplay}=await import('../../../js/render-host.js');
        nativeDisplay.signIn=active=>signIn(active,(url,fail)=>{
          const p=new URLSearchParams(new URL(url).hash.slice(1));
          rpc('desktop',me.session,{uid:me.uid,challenge:p.get('challenge')}).then(({code})=>
            localFetch('http://127.0.0.1:'+p.get('port')+'/return?state='+p.get('state')+'&code='+code)).catch(fail);
        });
        assert(ui.click('.atc-multi'));step++;
      }else if(step===1&&ui.click('.mp-google button'))step++;
      else if(step===2&&document.querySelector('.mp-world.relaxed')){
        await display.save(join(process.env.ATC_OUTPUT,'Multiplayer.png'));
        assert(ui.click('.mp-world.relaxed'));step++;
      }else if(step===3&&ui.click('.atc-city'))step++;
    },
    async entered({game,selected,display,hud,state,meter}){
      const {a,graphics,ui}=game;
      assert.equal(a.graphicsApi,'webgpu');
      assert.equal(graphics.backend.device,selected.device);
      assert.equal(step,4);assert(a.net?.online);
      const {CityNetWS}=await import('../../../js/netcity.js');
      assert.equal(CityNetWS.code,'relaxed');
      assert(CityNetWS.peers.has(other.uid));
      assert.equal(CityNetWS.uid(),me.uid);
      console.log('Native API verified:',a.graphicsApi,graphics.backend.label,'relaxed with peer');
      await sleep(100);
      hud.paint(a,state,meter,false);
      ui.paint({menu:false,game:a});
      display.updateHud(hud.g,true);
      await display.present(true);
      await display.save(join(process.env.ATC_OUTPUT,'Together.png'));
    },
  });
});
