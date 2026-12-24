// The way to the server today: one HTTPS request for each packet. The only file in here that knows about HTTP.
import { api } from '../../common/api.js';

export const http = {
  send: (packet, signal) => api('/driver/sync', { method: 'POST', signal, body: packet }),
  now: (packet, signal) => api('/driver/live', { method: 'POST', signal, body: packet }),
};
