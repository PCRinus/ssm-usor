import {
  createStarterPlan,
  type EvacuationPlanScene,
  parseEvacuationPlan,
} from '@ssm-usor/evacuation-plan';

export const EVACUATION_PLAN_DRAFT_STORAGE_KEY = 'ssm-usor:evacuation-plan:draft:v1';

export interface LoadedDraft {
  plan: EvacuationPlanScene;
  storageAvailable: boolean;
  hasSavedDraft: boolean;
}

export function loadStoredEvacuationPlanDraft(): LoadedDraft {
  try {
    const raw = window.localStorage.getItem(EVACUATION_PLAN_DRAFT_STORAGE_KEY);
    if (raw) {
      const parsed = parseEvacuationPlan(raw);
      if (parsed.ok) {
        return { plan: parsed.data, storageAvailable: true, hasSavedDraft: true };
      }
    }
    return {
      plan: createStarterPlan('birou_parter'),
      storageAvailable: true,
      hasSavedDraft: false,
    };
  } catch {
    return {
      plan: createStarterPlan('birou_parter'),
      storageAvailable: false,
      hasSavedDraft: false,
    };
  }
}

export function saveStoredEvacuationPlanDraft(plan: EvacuationPlanScene): boolean {
  try {
    window.localStorage.setItem(EVACUATION_PLAN_DRAFT_STORAGE_KEY, JSON.stringify(plan));
    return true;
  } catch {
    return false;
  }
}

export function clearStoredEvacuationPlanDraft(): boolean {
  try {
    window.localStorage.removeItem(EVACUATION_PLAN_DRAFT_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}
