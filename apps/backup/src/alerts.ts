import { discordWebhook } from '@ssm-usor/discord';

export function backupWebhook(url: string | undefined, what: string) {
  return discordWebhook(url, {
    what,
    async fetcher(input, init) {
      try {
        const response = await fetch(input, { ...init, redirect: 'manual' });
        if (response.redirected) {
          await response.body?.cancel();
          throw new Error();
        }
        return response;
      } catch {
        // The Discord helper logs exception messages, which could contain the webhook URL.
        throw new Error('Webhook request failed');
      }
    },
  });
}
