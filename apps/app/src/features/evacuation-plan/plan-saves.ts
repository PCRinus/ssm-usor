import type { EvacuationPlanScene } from '@ssm-usor/evacuation-plan';

import type { EvacuationPlanResponsePlan } from '@/api/generated/api';

export type SaveState = 'saved' | 'saving' | 'failed';

export function planSaves(
  initial: EvacuationPlanResponsePlan,
  save: (
    record: EvacuationPlanResponsePlan,
    scene: EvacuationPlanScene
  ) => Promise<EvacuationPlanResponsePlan>,
  report: (state: SaveState, error?: unknown) => void
) {
  let record = initial;
  let pending: EvacuationPlanScene | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<boolean> | undefined;

  async function drain() {
    try {
      while (pending) {
        const scene = pending;
        record = await save(record, scene);
        if (pending === scene) pending = undefined;
      }
      report('saved');
      return true;
    } catch (error) {
      report('failed', error);
      return false;
    } finally {
      running = undefined;
    }
  }
  function flush() {
    clearTimeout(timer);
    if (!pending) return Promise.resolve(true);
    if (!running) {
      report('saving');
      running = drain();
    }
    return running;
  }

  return {
    change(scene: EvacuationPlanScene) {
      pending = scene;
      if (running) return;
      report('saving');
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), 1100);
    },
    flush,
    dirty: () => !!pending,
    version: () => record.version,
    stop: () => clearTimeout(timer),
  };
}
