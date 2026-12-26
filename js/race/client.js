import { validId, validName, validTrace } from '../../server-city/races/course.js';
import { socialState, onSocial } from '../social/channel.js';
import { profiles } from './profiles.js';

const endpoint='https://among-the-city-races.digifycz.workers.dev/dubina-v1/';
export function errorText(error) {
  return error?.constructor===Error ? error.message : 'Spojení se serverem závodu se nezdařilo.';
}
const key='atc-race-dubina-v1';
function read(k) { try { return localStorage.getItem(key+k); } catch { return null; } }
function save(k,value) { try { localStorage.setItem(key+k,value); } catch {} }
let rider;
function guest() {
  if (!rider) {
    rider=read('-rider');
    if (!validId(rider)) { rider=crypto.randomUUID(); save('-rider',rider); }
  }
  return rider;
}

const riders=profiles({socialState,onSocial},guest);
export const raceProfile=()=>riders.current;
export const selectProfile=()=>riders.select();
const nameKey=()=>riders.current.uid ? '-name-'+riders.current.uid : '-name';
export function raceName() { return read(nameKey()) || 'Jezdec ' + crypto.randomUUID().slice(0,4); }
export function remember(name) { save(nameKey(),name); }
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
export async function leaderboard() {
  const board=await riders.board(post);
  if (!Array.isArray(board?.top)) throw new Error('Žebříček se nepodařilo načíst.');
  const n=board.finisherCount;
  // An older Worker only returns the first page. It gives no total.
  if (!Number.isSafeInteger(n) || n<board.top.length || (!n && board.best)) board.finisherCount=null;
  return board;
}
export const begin = () => riders.begin(post);
export const publish = (name,ticket,trace) => riders.publish(post,name,ticket,trace);
export async function replay(id) {
  const result=await post('replay',{id});
  if (result.id!==id || !validName(result.name) || !validTrace(result.trace) || result.trace.at(-1)[0]!==result.ms)
    throw new Error('Záznam soupeře se nepodařilo načíst.');
  const {name,ms,trace,bestMs}=result;
  return {id,name,ms,trace,bestMs:Number.isSafeInteger(bestMs) && bestMs>=60000 && bestMs<=ms ? bestMs : null};
}
