import { PRICE } from '../prices.js';

export const DURATION = 90;
export const LIMIT = 9;
export const LEVELS = ['Vlny', 'Vír', 'Kolos'];
export const readLsd = n => Number.isInteger(n) && n>=0 && n<=LIMIT ? n : 0;
const smooth = x => x<=0 ? 0 : x>=1 ? 1 : x*x*(3-2*x);
export const strength = t => smooth(t/11)*smooth((DURATION-t)/25);

export class Pocket {
  constructor(wallet) {
    this.wallet=wallet;
    this.restore(0);
  }
  restore(n) {
    this.count=readLsd(n);
    this.started=null;
    this.locked=false;
    this.level=1;
  }
  get active() { return this.started!==null; }
  get full() { return this.count>=LIMIT; }
  // One live offer per panel. A stale DOM callback or reentrant payment
  // listener cannot debit twice, even in a world where prices are zero.
  offer() {
    let spent=false;
    return (n=1)=>{
      if(spent || this.locked || !Number.isInteger(n) || n<1 || n>LIMIT-this.count) return false;
      this.locked=true;
      try {
        spent=this.wallet.pay(PRICE.lsd*n,'LSD');
        if(spent) this.count+=n;
        return spent;
      } finally { this.locked=false; }
    };
  }
  use(now,level=1) {
    if(!Number.isInteger(level) || level<1 || level>LEVELS.length) return false;
    if(!this.count || this.locked || this.active || !Number.isFinite(now)) return false;
    this.count--;
    this.level=level;
    this.started=now;
    return true;
  }
  end() { this.started=null; }
}
