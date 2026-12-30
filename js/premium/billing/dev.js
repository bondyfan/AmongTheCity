// Vite SSR only, shared with the local room and challenge adapters. All
// storage stays outside the public directory and Vite's source tree.
import { homedir } from 'node:os';
import { join } from 'node:path';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { BillingLedger } from './ledger.js';
import { localOrigin } from './auth.js';
import { stripeApi, requireValid } from './stripe.js';
import { isAccountUid } from './entitlement.js';

let shared;
export function premiumDevEnv() {
  if (shared) return shared;
  const vars = process.env;
  const GAME_ORIGIN = vars.ATC_PREMIUM_ORIGIN, ACCOUNT_ORIGIN = vars.ATC_PREMIUM_ACCOUNTS;
  if (!localOrigin(GAME_ORIGIN) || !localOrigin(ACCOUNT_ORIGIN) || GAME_ORIGIN === ACCOUNT_ORIGIN) return {};
  const env = {
    GAME_ORIGIN, ACCOUNT_ORIGIN,
    GAME_ACCOUNTS: { fetch: request => fetch(request, { signal: AbortSignal.timeout(8000) }) },
    STRIPE_SECRET_KEY: vars.STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET: vars.STRIPE_WEBHOOK_SECRET,
    STRIPE_PRICE_MONTHLY: vars.STRIPE_PRICE_MONTHLY,
    STRIPE_PORTAL_CONFIGURATION: vars.STRIPE_PORTAL_CONFIGURATION,
  };
  let api;
  try { api = stripeApi(env); } catch { return env; }
  const accounts = new Map();
  const dir = join(homedir(), '.local', 'state', 'among-the-city', 'stripe-test');
  env.PREMIUM_ACCOUNTS = {
    getByName(uid) {
      requireValid(isAccountUid(uid));
      if (accounts.has(uid)) return accounts.get(uid);
      const file = join(dir, uid + '.json');
      const ledger = new BillingLedger(api, {
        get() {
          try { return JSON.parse(readFileSync(file, 'utf8')); }
          catch (error) { if (error.code !== 'ENOENT') throw error; }
        },
        put(key, row) {
          mkdirSync(dir, { recursive: true, mode: 0o700 });
          writeFileSync(file + '.tmp', JSON.stringify(row), { mode: 0o600 });
          renameSync(file + '.tmp', file);
        },
      });
      accounts.set(uid, ledger);
      return ledger;
    },
  };
  shared = env;
  return env;
}
