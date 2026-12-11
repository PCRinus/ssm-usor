import {
  createStarterPlan,
  type EvacuationPlanScene,
  parseEvacuationPlan,
} from '@ssm-usor/evacuation-plan';

export const EVACUATION_PLAN_DRAFT_STORAGE_KEY = 'ssm-usor:evacuation-plan:draft:v1';

export function loadStoredEvacuationPlanDraft(): EvacuationPlanScene {
  try {
    const raw = window.localStorage.getItem(EVACUATION_PLAN_DRAFT_STORAGE_KEY);
    if (raw) {
      const parsed = parseEvacuationPlan(raw);
      if (parsed.ok) return parsed.data;
    }
  } catch {
    return createStarterPlan('birou_parter');
  }
  return createStarterPlan('birou_parter');
}

export function saveStoredEvacuationPlanDraft(plan: EvacuationPlanScene): boolean {
  try {
    window.localStorage.setItem(EVACUATION_PLAN_DRAFT_STORAGE_KEY, JSON.stringify(plan));
    return true;
  } catch {
    return false;
  }
}

export function clearStoredEvacuationPlanDraft(): void {
  try {
    window.localStorage.removeItem(EVACUATION_PLAN_DRAFT_STORAGE_KEY);
  } catch {
    // Browser privacy modes throw on storage access; nothing needs to be cleared.
  }
}
