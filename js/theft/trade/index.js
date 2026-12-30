import { createTools } from './tools.js';
import { createContracts } from './contracts.js';
import { mountShop } from './shop.js';
import { brokerPhone } from './phone.js';
import { brokerMessages } from './messages.js';

export function createTheftTrade({ dealer, phone, phoneHome, map, player, world, bag, notify, driving, parked,
  canSell, deliver, tierOf, enabled, net, isTarget }) {
  const host = { dealer, phone, map, player, world, bag, notify, driving, parked,
    canSell, deliver, tierOf, enabled, net, isTarget };
  const tools = createTools(host);
  const contracts = createContracts(host,tools);
  const inbox = brokerMessages({ dealer,phone,phoneHome,player,notify },tools,contracts);
  let shop, workshop;
  if (dealer && phone) {
    if (typeof document !== 'undefined' && !document.getElementById('atc-theft-trade')) {
      const link = document.createElement('link');
      link.id = 'atc-theft-trade';
      link.rel = 'stylesheet';
      link.href = new URL('./trade.css',import.meta.url).href;
      document.head.append(link);
    }
    dealer.trade = brokerPhone(host,tools,contracts);
    dealer.shop?.installTools?.(panel => shop = mountShop(panel,dealer,tools,contracts));
  }
  // Extensions only see a read-only view of the existing equipment.
  function attachWorkshop(create) {
    if (!shop || workshop) return;
    const view = create({
      quote:tools.quote, toolFor:tools.toolFor, current:tools.current,
      atShop:() => contracts.available() && dealer.ready && dealer.valid(),
    });
    const detach = shop.attachWorkshop(view.open);
    function dispose() {
      if (workshop?.dispose !== dispose) return;
      workshop = null;
      detach();
    }
    workshop = { dispose, observe:view.observe };
    return dispose;
  }
  return {
    step(dt) { contracts.step(dt); inbox.step?.(dt); },
    dispose() { workshop?.dispose(); inbox.clear?.(); },
    attachWorkshop,
    observeAttempt(card, info) { return workshop?.observe(card,info); },
    get skill() { return tools.skill; },
    toolFor:tools.toolFor, mistake:tools.mistake, success:tools.success,
  };
}
