import { isAccountUid } from './entitlement.js';
import { isCustomer, isPlan, requireValid, stripeRedirect, subscriptionState, validatePrice } from './stripe.js';

// A single actor per uid. Serialize read/Stripe/write, including across awaits.
// An interrupted POST can be replayed using its persisted idempotency key.
export class BillingLedger {
  #tail = Promise.resolve();
  constructor(api, storage) {
    this.api = api;
    this.storage = storage;
  }

  #run(uid, operation) {
    const job = this.#tail.then(async () => {
      const row = this.storage.get('billing') ?? { uid, events: [] };
      requireValid(isAccountUid(uid) && row.uid === uid);
      const commit = () => this.storage.put('billing', row);
      return operation(row, commit);
    });
    this.#tail = job.catch(() => {});
    return job;
  }

  async #refresh(row) {
    const next = await subscriptionState(this.api, row.uid, row.customer);
    if (next.active) delete row.checkout;
    row.status = next;
    return next;
  }

  status(uid) {
    return this.#run(uid, async (row, commit) => {
      const state = await this.#refresh(row);
      if (row.customer) commit();
      return state;
    });
  }

  reconcile(uid, customer, eventId) {
    return this.#run(uid, async (row, commit) => {
      if (!isCustomer(customer) || row.customer !== customer || row.events.includes(eventId)) return;
      await this.#refresh(row);
      // One atomic record. An ID is never committed before a successful read.
      // Evicted duplicates are harmless, they only trigger another fresh read.
      row.events = [...row.events.slice(-255), eventId];
      commit();
    });
  }

  portal(uid) {
    return this.#run(uid, async row => {
      if (!isCustomer(row.customer)) return null;
      const api = this.api;
      const config = await api.call('billing_portal/configurations/' + api.portal);
      requireValid(config.id === api.portal && config.active === true &&
        config.features?.subscription_update?.enabled === false &&
        config.features?.subscription_cancel?.enabled === true &&
        config.features.subscription_cancel.mode === 'at_period_end');
      const session = await api.call('billing_portal/sessions', {
        customer: row.customer, return_url: api.home, configuration: api.portal,
      }, crypto.randomUUID());
      return stripeRedirect(session, row.customer, true);
    });
  }

  async #createSession(row, commit) {
    const { checkout, customer, uid } = row;
    // A replay after a configuration change must never send a retired price.
    requireValid(isPlan(checkout.plan) && checkout.price === this.api.prices[checkout.plan] &&
      isCustomer(customer) && typeof checkout.key === 'string' && checkout.key.length === 36);
    const session = await this.api.call('checkout/sessions', {
      mode: 'subscription', customer, currency: 'czk', client_reference_id: uid,
      'payment_method_types[0]': 'card', 'adaptive_pricing[enabled]': 'false',
      'line_items[0][price]': checkout.price, 'line_items[0][quantity]': '1',
      'subscription_data[metadata][atc_uid]': uid, 'subscription_data[metadata][atc_plan]': checkout.plan,
      success_url: this.api.home, cancel_url: this.api.home,
    }, checkout.key);
    requireValid(/^cs_test_[a-zA-Z0-9]+$/.test(session.id) && session.customer === customer &&
      session.mode === 'subscription' && session.client_reference_id === uid);
    checkout.id = session.id;
    commit();
    return session;
  }

  checkout(uid, plan) {
    return this.#run(uid, async (row, commit) => {
      const api = this.api;
      requireValid(isPlan(plan));
      const price = await api.call('prices/' + api.prices[plan]);
      requireValid(price.active === true && validatePrice(price, plan, api.prices[plan]));
      if (!row.customer) {
        const owner = await api.call('customers', { 'metadata[atc_uid]': uid }, 'atc-test-customer-' + uid);
        requireValid(isCustomer(owner.id) && owner.metadata?.atc_uid === uid);
        row.customer = owner.id;
        commit();
      }

      // Never create a second subscription for a paused, past-due, incomplete
      // or cancelling membership. Its owner must use the portal instead.
      const state = await this.#refresh(row);
      commit();
      if (!state.checkoutAvailable) return null;

      if (row.checkout) {
        const previous = row.checkout;
        if (!previous.id) await this.#createSession(row, commit);
        requireValid(/^cs_test_[a-zA-Z0-9]+$/.test(previous.id));
        const path = 'checkout/sessions/' + previous.id;
        const existing = await api.call(path);
        requireValid(existing.customer === row.customer && existing.id === previous.id);
        if (existing.status === 'open') {
          if (previous.price === price.id && previous.plan === plan) return stripeRedirect(existing, row.customer);
          const ended = await api.call(path + '/expire', {}, 'expire-' + previous.id);
          requireValid(ended.status === 'expired' && ended.id === previous.id);
        } else if (existing.status === 'complete') {
          // A just-completed checkout may not yet be visible in the list.
          if (!/^sub_[a-zA-Z0-9]+$/.test(existing.subscription)) return null;
          const linked = await api.call('subscriptions/' + existing.subscription);
          if (linked.customer !== row.customer || !['canceled', 'incomplete_expired'].includes(linked.status)) return null;
        } else requireValid(existing.status === 'expired');
      }
      row.checkout = { key: crypto.randomUUID(), price: price.id, plan };
      commit();
      return stripeRedirect(await this.#createSession(row, commit), row.customer);
    });
  }
}
