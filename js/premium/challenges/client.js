import { fields, PATH, readChallenge, readJson, validId } from './protocol.js';

const messages = {
  401: 'Přihlas se znovu ke svému účtu.',
  403: 'Server nepotvrdil oprávnění ke sdílení.',
  404: 'Výzva už není dostupná.',
  413: 'Záznam je na sdílení příliš velký.',
  422: 'Trasa nebo záznam neprošly kontrolou.',
  429: 'Limit sdílení je vyčerpaný. Zkus to později.',
};

export function challengeClient(signal, send = fetch) {
  async function post(action, data) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    const timeout = setTimeout(abort, 12000);
    signal?.addEventListener('abort', abort, { once: true });
    let status;
    try {
      if (signal?.aborted) throw Error();
      const response = await send(PATH + action, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        credentials: 'same-origin', cache: 'no-store', redirect: 'error',
        signal: controller.signal, body: JSON.stringify(data),
      });
      if (response.ok) return await readJson(response);
      status = response.status;
    } catch { /* Do not surface remote error text or credentials. */ }
    finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abort);
    }
    throw Error(messages[status] || 'Server výzev je v přípravě nebo není dostupný.');
  }
  async function share(action, data) {
    const result = await post(action, data);
    if (!fields(result, ['id']) || !validId(result.id)) throw Error('Neplatná odpověď serveru výzev.');
    return result.id;
  }
  return {
    create: (uid, route, ghost) => share('create', { uid, route, ghost }),
    reply: (id, ghost) => share('reply', { id, ghost }),
    async read(id) {
      if (!validId(id)) throw Error('Neplatný odkaz na výzvu.');
      const challenge = readChallenge(await post('read', { id }));
      if (!challenge || challenge.id !== id) throw Error('Neplatná výzva nebo záznam soupeře.');
      return challenge;
    },
  };
}
