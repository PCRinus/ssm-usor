import { createCaptureSession, maskPersonalPatterns, replayPrivacy } from '@ssm-usor/observability';

import { projectToken } from './project-token';

// A heading can be a participant's name. Only the marked element's own text is reviewed.
export function maskPortalText(text: string, element?: Element | null) {
  return element?.hasAttribute('data-replay-copy')
    ? maskPersonalPatterns(text)
    : text.replace(/\S/g, '*');
}

export const portalReplay = {
  ...replayPrivacy(),
  maskTextFn: maskPortalText,
  // rrweb still reports pointer positions over blocked checkboxes, revealing the answer.
  sampling: { mousemove: false as const },
};

export const captureSession = createCaptureSession({
  token: projectToken,
  recording: portalReplay,
});

export const captureEvent = captureSession.capture;
