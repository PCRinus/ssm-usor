import { captureEvent } from '@/app/observability/posthog';

// Never the typed term (ADR 052).
export function captureSearchOpened() {
  captureEvent('search_opened', {});
}

export function captureSearchResultOpened(
  kind: 'client' | 'offer' | 'employee' | 'page' | 'help' | 'more'
) {
  captureEvent('search_result_opened', { kind });
}
