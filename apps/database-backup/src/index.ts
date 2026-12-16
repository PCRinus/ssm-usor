import { Container } from '@cloudflare/containers';

import { storeExport } from './store';

export class DatabaseExport extends Container<Cloudflare.ProductionEnv> {
  defaultPort = 8080;
  sleepAfter = '2m';
  enableInternet = true;
  envVars = {
    PGHOST: 'db.xvhiwymggufbvjdfywjg.supabase.co',
    PGPASSWORD: this.env.EXPORT_PASSWORD,
    EXPORT_ROOT_CA: this.env.EXPORT_ROOT_CA,
    AGE_RECIPIENT: this.env.AGE_RECIPIENT,
  };
}

export default {
  async scheduled({ scheduledTime }, env) {
    if (env.ENVIRONMENT !== 'production') return;
    if (
      !env.EXPORT_PASSWORD ||
      !env.EXPORT_ROOT_CA ||
      !env.AGE_RECIPIENT ||
      !env.EXPORTER ||
      !env.ARCHIVES
    ) {
      throw new Error('Missing database export configuration');
    }
    const exporter = env.EXPORTER.jurisdiction('eu').getByName('nightly');
    const archive = await exporter.fetch('http://exporter/export', { method: 'POST' });
    await storeExport(env.ARCHIVES, archive, scheduledTime);
  },
} satisfies ExportedHandler<Cloudflare.Env>;
