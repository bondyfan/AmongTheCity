import { SERVER_URL } from '../../server-config.js';
import { accountProxy } from '../../server-city/account-proxy.js';

export function onRequestPost({ request, params, env }) {
  return accountProxy(request, params.action, SERVER_URL, env?.GAME_ACCOUNTS);
}
