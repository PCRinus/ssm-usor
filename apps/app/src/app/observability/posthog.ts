import { createCaptureSession, replayPrivacy } from '@ssm-usor/observability';

import { projectToken } from './project-token';
import { maskReplayInput, maskReplayText } from './replay-masking';

export const captureSession = createCaptureSession({
  token: projectToken,
  recording: { ...replayPrivacy(maskReplayInput), maskTextFn: maskReplayText },
});

export const captureEvent = captureSession.capture;
