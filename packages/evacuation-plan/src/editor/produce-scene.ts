import type { EvacuationPlanScene } from '../schema';

const DRAFT_STATE = Symbol('evp-draft-state');

interface DraftState<T extends object = object> {
  base: T;
  copy: T | null;
  parent: DraftState | null;
}

interface DraftRecord<T extends object = object> {
  state: DraftState<T>;
  proxy: T;
}

function isObject(value: unknown): value is object {
  return value !== null && typeof value === 'object';
}

function shallowClone<T extends object>(value: T): T {
  return (Array.isArray(value) ? value.slice() : { ...value }) as T;
}

function stateOf(value: unknown): DraftState | undefined {
  if (!isObject(value)) return undefined;
  return (value as Record<symbol, DraftState | undefined>)[DRAFT_STATE];
}

function markDirty(state: DraftState): object {
  if (!state.copy) {
    state.copy = shallowClone(state.base);
    if (state.parent) markDirty(state.parent);
  }
  return state.copy;
}

// Copy-on-write structural sharing so unchanged rooms/geometry keep object identity across drag frames.
export function produceScene(
  base: EvacuationPlanScene,
  updater: (draft: EvacuationPlanScene) => void
): EvacuationPlanScene {
  const drafts = new WeakMap<object, DraftRecord>();

  function getOrCreate<T extends object>(target: T, parent: DraftState | null): DraftRecord<T> {
    const existing = drafts.get(target);
    if (existing) return existing as DraftRecord<T>;

    const state: DraftState<T> = { base: target, copy: null, parent };
    const proxy = new Proxy(target, {
      get(_t, prop, receiver) {
        if (prop === DRAFT_STATE) return state;
        const source = state.copy ?? state.base;
        const value = Reflect.get(source, prop, receiver);
        if (typeof prop === 'symbol' || !isObject(value) || stateOf(value)) {
          return value;
        }
        return getOrCreate(value, state).proxy;
      },
      set(_t, prop, value) {
        const copy = markDirty(state) as Record<PropertyKey, unknown>;
        copy[prop] = value;
        return true;
      },
      deleteProperty(_t, prop) {
        const copy = markDirty(state) as Record<PropertyKey, unknown>;
        return Reflect.deleteProperty(copy, prop);
      },
      has(_t, prop) {
        return Reflect.has(state.copy ?? state.base, prop);
      },
      ownKeys() {
        return Reflect.ownKeys(state.copy ?? state.base);
      },
      getOwnPropertyDescriptor(_t, prop) {
        return Reflect.getOwnPropertyDescriptor(state.copy ?? state.base, prop);
      },
    });

    const record: DraftRecord<T> = { state, proxy };
    drafts.set(target, record);
    return record;
  }

  function finalize(value: unknown): unknown {
    if (!isObject(value)) return value;
    const proxyState = stateOf(value);
    const state = proxyState ?? drafts.get(value)?.state;
    if (state) {
      if (!state.copy) return state.base;
      const target = state.copy;
      if (Array.isArray(target)) {
        for (let i = 0; i < target.length; i += 1) {
          target[i] = finalize(target[i]);
        }
      } else {
        const rec = target as Record<string, unknown>;
        for (const key of Object.keys(rec)) {
          rec[key] = finalize(rec[key]);
        }
      }
      return target;
    }
    if (Array.isArray(value)) {
      let changed = false;
      const out = value.map((item) => {
        const resolved = finalize(item);
        if (resolved !== item) changed = true;
        return resolved;
      });
      return changed ? out : value;
    }
    return value;
  }

  const root = getOrCreate(base, null);
  updater(root.proxy);
  return finalize(root.proxy) as EvacuationPlanScene;
}
