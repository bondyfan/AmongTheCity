import { validId, validName, validTrace } from '../../server-city/races/course.js';

const endpoint='https://among-the-city-races.digifycz.workers.dev/dubina-v1/';
const key='atc-race-dubina-v1';
function read(k) { try { return localStorage.getItem(key+k); } catch { return null; } }
function save(k,value) { try { localStorage.setItem(key+k,value); } catch {} }
let rider;
function identity() {
  if (!rider) {
    rider=read('-rider');
    if (!validId(rider)) { rider=crypto.randomUUID(); save('-rider',rider); }
  }
  return rider;
}

export function raceName() { return read('-name') || 'Jezdec ' + crypto.randomUUID().slice(0,4); }
export function remember(name) { save('-name',name); }
export const challengeLink = id => location.origin + location.pathname + '#dubina/' + id;

async function post(action,data) {
  const res=await fetch(endpoint+action,{method:'POST',credentials:'omit',
    signal:AbortSignal.timeout(8000),headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  if (!res.ok) {
    const message = {404:'Výzva už není dostupná.',409:'Platnost startu vypršela.',
      422:'Záznam jízdy neprošel kontrolou.',429:'Příliš mnoho pokusů. Zkus to za minutu.'};
    throw new Error(message[res.status] || 'Server závodu je nedostupný.');
  }
  return res.json();
}
export const leaderboard = () => post('board',{rider:identity()});
export const begin = () => post('start',{rider:identity()});
export const publish = (name,ticket,trace) => post('finish',{rider:identity(),name,ticket,trace});
export async function replay(id) {
  const result=await post('replay',{id});
  if (result.id!==id || !validName(result.name) || !validTrace(result.trace) || result.trace.at(-1)[0]!==result.ms)
    throw new Error('Záznam soupeře se nepodařilo načíst.');
  const {name,ms,trace,bestMs}=result;
  return {id,name,ms,trace,bestMs:Number.isSafeInteger(bestMs) && bestMs>=60000 && bestMs<=ms ? bestMs : null};
}
