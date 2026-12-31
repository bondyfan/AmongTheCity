import {createServer} from 'node:http';
import {randomBytes,createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {join} from 'node:path';
import {SERVER_URL} from '../../server-config.js';

const network=globalThis.fetch;
const token=/^[0-9a-f]{64}\.[0-9a-f]{32}$/;
let session;
function rpc(action,secret,body,signal){
  return network(SERVER_URL+'/account/'+action,{method:'POST',redirect:'error',signal,
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+secret},body});
}
export async function nativeAccount(path,init){
  if(!/^\/account\/(profile|join|save|character|logout|delete|feedback)$/.test(path)||init?.method!=='POST')
    return Response.json({},{status:403});
  const action=path.slice(9);
  if(!session)return Response.json({},{status:action==='profile'?200:401});
  const res=await rpc(action,session,init.body,init.signal);
  if(res.status===401||res.ok&&['logout','delete'].includes(action))session=undefined;
  return res;
}
function browser(url,fail){
  const windows=process.platform==='win32';
  const app=windows?join(process.env.SystemRoot,'System32','rundll32.exe'):'/usr/bin/open';
  execFile(app,windows?['url.dll,FileProtocolHandler',url]:[url],{windowsHide:true},err=>{if(err)fail(err);});
}
// Only an opaque one-time code passes through loopback. The verifier never
// leaves the game except over HTTPS to the configured account service.
export function signIn(active,launch=browser,exchange=rpc){
  const state=randomBytes(24).toString('hex'),verifier=randomBytes(32).toString('hex');
  const challenge=createHash('sha256').update(verifier).digest('hex');
  let server,timer,limit,busy=false;
  return new Promise((resolve,reject)=>{
    server=createServer({requestTimeout:5000,headersTimeout:5000},async(req,res)=>{
      const url=new URL('http://127.0.0.1'+req.url);
      const code=url.searchParams.get('code');
      res.setHeader('Cache-Control','no-store');
      res.setHeader('Referrer-Policy','no-referrer');
      res.setHeader('Content-Type','text/plain; charset=utf-8');
      if(req.method!=='GET'||req.headers.host!=='127.0.0.1:'+server.address()?.port||
        url.pathname!=='/return'||url.searchParams.get('state')!==state||!token.test(code)||busy||!active()){
        res.writeHead(400);res.end('Neplatný požadavek.');return;
      }
      busy=true;
      try{
        const result=await exchange('exchange',code,JSON.stringify({verifier}),AbortSignal.timeout(10000));
        const data=await result.json();
        if(!active()||!result.ok||!token.test(data.session))throw Error('Přihlášení vypršelo.');
        session=data.session;
        res.end('Přihlášení je hotové. Vrať se do hry Among The City.');
        resolve();
      }catch(e){res.writeHead(403);res.end('Přihlášení se nezdařilo.');reject(e);}
    });
    server.on('error',reject);
    timer=setInterval(()=>{if(!active())reject(Error('Zrušeno'));},400);
    limit=setTimeout(()=>reject(Error('Čas přihlášení vypršel')),180000);
    server.listen(0,'127.0.0.1',()=>{
      launch('https://amongthecity.pages.dev/windows-login#'+new URLSearchParams({
        state,port:String(server.address().port),challenge}),reject);
    });
  }).finally(()=>{clearInterval(timer);clearTimeout(limit);server.close();});
}
