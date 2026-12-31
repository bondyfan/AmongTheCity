import { searchSession } from './search-data.js';

const receive = searchSession(result => self.postMessage(result));
self.onmessage = event => receive(event.data);
