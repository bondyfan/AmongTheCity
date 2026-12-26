import { DurableObject } from 'cloudflare:workers';
import { setup, prune, results } from './results.js';
import { validId, validTrace } from './course.js';

export class RaceBoard extends DurableObject {
  constructor(ctx,env) {
    super(ctx,env);
    this.storage = ctx.storage;
    setup(this.storage.sql);
  }
  async request(action,input) {
    if (action === 'start' && !(await this.storage.getAlarm()))
      await this.storage.setAlarm(Date.now()+3600000);
    return this.storage.transactionSync(() => results(this.storage.sql,action,input,Date.now()));
  }
  // Private Durable Object RPC only. Never expose the rider through replay.
  ownedFinish(rider, id, ms, goAt) {
    if (!validId(rider) || !validId(id) || !Number.isSafeInteger(ms) || !Number.isSafeInteger(goAt)) return false;
    const row = this.storage.sql.exec(
      'SELECT trace FROM runs WHERE id=? AND rider=? AND ms=? AND created>=?',
      id, rider, ms, goAt + ms - 250).toArray()[0];
    if (!row) return false;
    const trace = JSON.parse(row.trace);
    return validTrace(trace) && trace.at(-1)[0] === ms;
  }
  async alarm() {
    const sql = this.storage.sql;
    prune(sql,Date.now());
    if (sql.exec('SELECT 1 FROM runs LIMIT 1').toArray().length || sql.exec('SELECT 1 FROM starts LIMIT 1').toArray().length)
      await this.storage.setAlarm(Date.now()+3600000);
  }
}

// Bounded, per-isolate burst guard. Never persist addresses in the board.
const bursts = new Map();
function allowed(ip, cost) {
  const t = Date.now();
  let b = bursts.get(ip);
  if (!b || t >= b.until) {
    if (bursts.size >= 4096) bursts.delete(bursts.keys().next().value);
    bursts.set(ip,b={until:t+60000,left:120});
  }
  b.left -= cost;
  return b.left >= 0;
}
const headers = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST, OPTIONS',
  'Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'3600','Cache-Control':'no-store'};
const reply = (data,status=200) => Response.json(data,{status,headers});
export default {
  async fetch(req,env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null,{status:204,headers});
    if (req.method === 'GET' && url.pathname === '/health') return reply({course:'dubina-v1'});
    const action = /^\/dubina-v1\/(board|start|finish|replay)$/.exec(url.pathname)?.[1];
    if (!action || req.method !== 'POST') return reply({},404);
    if (!allowed(req.headers.get('CF-Connecting-IP') || 'local',action === 'board' ? 1 : 4)) return reply({},429);
    if (!req.headers.get('content-type')?.startsWith('application/json') || !req.body) return reply({},400);
    let input;
    try {
      const max = action === 'finish' ? 145000 : 512;
      if (Number(req.headers.get('content-length')) > max) return reply({},413);
      let n=0, raw='';
      const decoder=new TextDecoder();
      for await (const chunk of req.body) {
        if ((n+=chunk.byteLength)>max) return reply({},413);
        raw+=decoder.decode(chunk,{stream:true});
      }
      input=JSON.parse(raw+decoder.decode());
      if (!input || typeof input!=='object' || Array.isArray(input)) return reply({},400);
    } catch { return reply({},400); }
    const result = await env.BOARDS.getByName('dubina-v1').request(action,input);
    return reply(result,result.error || 200);
  }
};
