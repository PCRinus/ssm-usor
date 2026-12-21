import type { EvacuationPlanScene } from '../schema';

const DRAFT_STATE = Symbol('evp-draft-state');

interface DraftState<T extends object = object> {
  base: T;
  copy: T | null;
  parent: DraftState | null;
  fromBase: boolean;
}

interface DraftRecord<T extends object = object> {
  state: DraftState<T>;
  proxy: T;
}

function isObject(value: unknown): value is object {
  return value !== null && typeof value === 'object';
}

function isPlainObject(value: object): boolean {
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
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

  function getOrCreate<T extends object>(
    target: T,
    parent: DraftState | null,
    fromBase: boolean
  ): DraftRecord<T> {
    const existing = drafts.get(target);
    if (existing) return existing as DraftRecord<T>;

    const state: DraftState<T> = { base: target, copy: null, parent, fromBase };
    const proxy = new Proxy(target, {
      get(_t, prop, receiver) {
        if (prop === DRAFT_STATE) return state;
        const source = state.copy ?? state.base;
        const value = Reflect.get(source, prop, receiver);
        if (typeof prop === 'symbol' || !isObject(value) || stateOf(value)) {
          return value;
        }
        const childFromBase =
          state.fromBase && (!state.copy || Object.is(Reflect.get(state.base, prop), value));
        return getOrCreate(value, state, childFromBase).proxy;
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

  const finalized = new WeakMap<object, unknown>();

  function finalizePlain(value: object): unknown {
    if (finalized.has(value)) return finalized.get(value);
    if (Array.isArray(value)) {
      let changed = false;
      const out = value.map((item) => {
        const resolved = finalize(item);
        if (resolved !== item) changed = true;
        return resolved;
      });
      const result = changed ? out : value;
      finalized.set(value, result);
      return result;
    }
    if (isPlainObject(value)) {
      let changed = false;
      const rec = value as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(rec)) {
        const original = rec[key];
        const resolved = finalize(original);
        if (resolved !== original) changed = true;
        out[key] = resolved;
      }
      const result = changed ? out : value;
      finalized.set(value, result);
      return result;
    }
    return value;
  }

  function finalize(value: unknown): unknown {
    if (!isObject(value)) return value;
    const proxyState = stateOf(value);
    const state = proxyState ?? drafts.get(value)?.state;
    if (state) {
      if (!state.copy) {
        return state.fromBase ? state.base : finalizePlain(state.base);
      }
      const target = state.copy;
      if (finalized.has(target)) return finalized.get(target);
      finalized.set(target, target);
      if (Array.isArray(target)) {
        const baseArr = state.fromBase && Array.isArray(state.base) ? state.base : null;
        for (let i = 0; i < target.length; i += 1) {
          const item = target[i];
          if (
            baseArr &&
            i < baseArr.length &&
            Object.is(baseArr[i], item) &&
            isObject(item) &&
            !drafts.has(item)
          ) {
            continue;
          }
          target[i] = finalize(item);
        }
      } else {
        const rec = target as Record<string, unknown>;
        const baseRec = state.fromBase ? (state.base as Record<string, unknown>) : null;
        for (const key of Object.keys(rec)) {
          const item = rec[key];
          if (baseRec && Object.is(baseRec[key], item) && isObject(item) && !drafts.has(item)) {
            continue;
          }
          rec[key] = finalize(item);
        }
      }
      return target;
    }
    return finalizePlain(value);
  }

  const root = getOrCreate(base, null, true);
  updater(root.proxy);
  return finalize(root.proxy) as EvacuationPlanScene;
}
