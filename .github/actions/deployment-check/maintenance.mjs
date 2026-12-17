import { WorkerEntrypoint } from 'cloudflare:workers';

function unavailable() {
  return new globalThis.Response('Maintenance', {
    status: 503,
    headers: { 'Cache-Control': 'no-store', 'X-SSM-Maintenance': 'file-publication' },
  });
}

export class Admin extends WorkerEntrypoint {
  fetch() {
    return unavailable();
  }
}

export default {
  fetch: unavailable,
  queue(batch) {
    batch.retryAll({ delaySeconds: 3600 });
  },
  scheduled() {},
};
