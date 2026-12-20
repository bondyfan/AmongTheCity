import { PRICE } from '../prices.js';

export const DURATION = 90;
const LIMIT = 9;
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
  }
  get active() { return this.started!==null; }
  get full() { return this.count>=LIMIT; }
  // One live offer per panel. A stale DOM callback or reentrant payment
  // listener cannot debit twice, even in a world where prices are zero.
  offer() {
    let spent=false;
    return ()=>{
      if(spent || this.locked || this.full) return false;
      this.locked=true;
      try {
        spent=this.wallet.pay(PRICE.lsd,'LSD');
        if(spent) this.count++;
        return spent;
      } finally { this.locked=false; }
    };
  }
  use(now) {
    if(!this.count || this.locked || this.active || !Number.isFinite(now)) return false;
    this.count--;
    this.started=now;
    return true;
  }
  end() { this.started=null; }
}
