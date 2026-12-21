import { el } from '../panel.js';
import { PRICE, kc } from '../prices.js';
import { charge } from '../playrules.js';
import { DURATION, LIMIT, LEVELS } from './inventory.js';

// Single transaction with a fresh affordability and capacity check on acceptance.
export function offerPanel(panel, pocket, wallet, accept) {
  const price=charge(PRICE.lsd);
  const remaining=LIMIT-pocket.count;
  const item=el('div','prism-ticket');
  const label=el('div','');
  label.append(el('strong','','LSD'),el('div','',price ? kc(price)+' za kus' : 'Zdarma'));
  item.append(label,el('span','',pocket.count+' / '+LIMIT+' v tašce'));
  const line=el('label','prism-quantity','Počet kusů');
  const select=el('select','');
  for(let n=1;n<=remaining;n++) {
    const option=el('option','',n+' ks');
    option.value=String(n);
    select.append(option);
  }
  select.disabled=!remaining;
  line.append(select);
  const note=el('p','atc-pn-note');
  const actions=el('div','atc-pn-actions prism-sum');
  const total=el('strong','');
  const btn=el('button','atc-btn');
  let qty=1;
  function refresh() {
    panel.sub.textContent=kc(wallet.money());
    total.textContent=price?'Celkem '+kc(qty*price):'Zdarma';
    btn.textContent='Koupit '+qty+' ks';
    btn.disabled=pocket.full || !wallet.canPay(qty*price);
    note.textContent=pocket.full ? 'V tašce už máš maximum.' : btn.disabled
      ? 'Chybí ti '+kc(qty*price-wallet.money())+'.'
      : 'V tašce (I) si vybereš jednu ze tří úrovní vidin.';
  }
  select.onchange=()=>{ qty=Number(select.value); refresh(); };
  btn.onclick=()=>{
    if(!btn.disabled && panel.isOpen && panel.body.contains(btn) && !accept(qty)) refresh();
  };
  refresh();
  actions.append(total,btn);
  panel.body.replaceChildren(item,line,note,actions);
}

const details=[
  'Vlnící se dlažba, barevné fasády a světelné pásy.',
  'Město se skládá do spirál. Vzduchem plují skleněné střepy.',
  'Nad střechami se probouzí obr. Zvedni oči k obloze.'
];

export function levelPicker(select) {
  const box=el('div','prism-picker');
  const choices=el('div','prism-levels');
  const detail=el('div','atc-pn-note',details[0]);
  detail.setAttribute('aria-live','polite');
  LEVELS.forEach((title,i)=>{
    const label=el('label','');
    const input=el('input','');
    input.type='radio'; input.name='prism-level'; input.value=String(i+1);
    input.checked=i===0;
    input.onchange=()=>{
      if(input.checked) { detail.textContent=details[i]; select(i+1); }
    };
    label.append(input,el('span','',i+1+' · '+title));
    choices.append(label);
  });
  box.append(choices,detail,el('div','prism-cost','1 ks  ·  '+DURATION+' s  ·  9 ztlumit  ·  0 ukončit'));
  return box;
}
