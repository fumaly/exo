/**
 * @fumaly/exo reactivity: a small, independently testable dependency-tracking
 * system with microtask-batched effects.
 *
 * Primitives:
 * - `state(v)`          read/write reactive value (`count.value++`)
 * - `effect(fn)`        run fn now, re-run when its dependencies change
 * - `memo(fn)`          lazy cached derivation (recomputes on read when dirty)
 * - `computed(fn)`      eager derivation kept up to date by an internal effect
 * - `cleanup(fn)`       run fn before the enclosing effect re-runs, or on dispose
 * - `flushEffects()`    process pending scheduled effects synchronously
 *
 * Effects created while another effect runs become owned by it: render
 * effects own the effects created during a component render, so everything
 * created inside a component is disposed when the component unmounts.
 */
import { devWarn } from '@exo-js/shared';

type CleanupFn = () => void;

/** Anything that can be subscribed to: `state` and `memo` values. */
interface Dep {
  subscribe(sub: Subscriber): void;
  unsubscribe(sub: Subscriber): void;
}

/** Something that reacts when a dependency changes. */
interface Subscriber extends Disposable {
  onNotify(): void;
}

interface Disposable {
  dispose(): void;
}

/** Union of the tracking targets (effects and memos). */
interface TrackingTarget {
  deps: Set<Dep>;
  owned: Set<Disposable> | null;
}

type ActiveTarget = EffectNode | MemoSignal<unknown>;

export interface State<T> {
  get value(): T;
  set value(next: T);
}

export interface Memo<T> {
  get value(): T;
}

export interface EffectHandle extends Disposable {}

/** A callback that returns an optional cleanup function. */
type EffectFn = () => CleanupFn | undefined;

/** Effects may return a cleanup function or nothing at all. */
type EffectCallback = EffectFn | (() => void);

const MAX_RUNS_PER_FLUSH = 1000;

class StateSignal<T> implements Dep {
  private _value: T;
  private subs = new Set<Subscriber>();

  constructor(initial: T) {
    this._value = initial;
  }

  get value(): T {
    const active: ActiveTarget | null = activeTarget;
    if (active) {
      this.subs.add(active as Subscriber);
      active.deps.add(this);
    }
    return this._value;
  }

  set value(next: T) {
    if (Object.is(this._value, next)) {
      return;
    }
    this._value = next;
    for (const sub of [...this.subs]) {
      sub.onNotify();
    }
  }

  subscribe(sub: Subscriber): void {
    this.subs.add(sub);
  }

  unsubscribe(sub: Subscriber): void {
    this.subs.delete(sub);
  }
}

export class EffectNode implements Subscriber, TrackingTarget, Disposable {
  readonly fn: EffectCallback;
  readonly renderScope: boolean;
  readonly name: string;
  deps = new Set<Dep>();
  /** Resources (effects, memos, computeds) created while this effect ran. */
  owned: Set<Disposable> | null = null;
  /**
   * Render-scoped reactive cells (`state`/`memo`/`computed` created inside a
   * component body) are cached in call order so they survive re-renders.
   */
  renderCache: unknown[] = [];
  renderCacheIndex = 0;
  private cleanups: CleanupFn[] = [];
  /** @internal disposed flag is read by the renderers. */
  disposed = false;

  constructor(fn: EffectCallback, name: string, renderScope: boolean) {
    this.fn = fn;
    this.name = name;
    this.renderScope = renderScope;
  }

  onNotify(): void {
    if (this.disposed) {
      return;
    }
    scheduleEffect(this);
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    pendingEffects.delete(this);
    this.runCleanups();
    this.disposeOwned();
    this.detachDeps();
  }

  private runCleanups(): void {
    const cleanups = this.cleanups;
    this.cleanups = [];
    for (let i = cleanups.length - 1; i >= 0; i--) {
      const cleanup = cleanups[i];
      if (cleanup !== undefined) {
        safeCall(cleanup);
      }
    }
  }

  private disposeOwned(): void {
    if (this.owned) {
      const owned = [...this.owned];
      this.owned.clear();
      for (const node of owned) {
        node.dispose();
      }
    }
  }

  detachDeps(): void {
    for (const dep of this.deps) {
      dep.unsubscribe(this);
    }
    this.deps.clear();
  }

  /** Register a cleanup callback for this effect. */
  addCleanup(fn: CleanupFn): void {
    this.cleanups.push(fn);
  }

  /** Track a resource created inside this effect. */
  adopt(node: Disposable): void {
    if (!this.owned) {
      this.owned = new Set();
    }
    this.owned.add(node);
  }

  /** Drop resources owned by the previous run of a render-scoped effect. */
  releaseOwned(): void {
    this.disposeOwned();
  }

  run(): void {
    if (this.disposed) {
      return;
    }
    this.runCleanups();
    if (this.renderScope) {
      // Effects/memos created during the previous component render are
      // recreated on each render; release them to avoid duplicates.
      this.releaseOwned();
      this.renderCacheIndex = 0;
    }
    this.detachDeps();

    const previous = activeTarget;
    activeTarget = this;
    try {
      const maybeCleanup = this.fn();
      if (typeof maybeCleanup === 'function') {
        this.addCleanup(maybeCleanup);
      }
    } finally {
      activeTarget = previous;
      if (this.renderScope) {
        // Drop cache slots no longer produced by this render (conditional
        // cell creation is not supported, same as React's hook rules).
        this.renderCache.length = this.renderCacheIndex;
      }
    }
  }
}

class MemoSignal<T> implements Dep, Subscriber, TrackingTarget, Disposable {
  private _value: T;
  private hasValue = false;
  private dirty = true;
  private subs = new Set<Subscriber>();
  readonly deps = new Set<Dep>();
  owned = null;

  constructor(private readonly compute: () => T) {
    this._value = undefined as T;
  }

  get value(): T {
    const active: ActiveTarget | null = activeTarget;
    if (active) {
      this.subs.add(active as Subscriber);
      active.deps.add(this);
    }
    if (this.dirty) {
      this.recompute();
    }
    return this._value;
  }

  private recompute(): void {
    const previous = activeTarget;
    activeTarget = this;
    try {
      this._value = this.compute();
      this.dirty = false;
      this.hasValue = true;
    } finally {
      activeTarget = previous;
    }
  }

  onNotify(): void {
    this.dirty = true;
    if (this.hasValue) {
      for (const sub of [...this.subs]) {
        sub.onNotify();
      }
    }
  }

  subscribe(sub: Subscriber): void {
    this.subs.add(sub);
  }

  unsubscribe(sub: Subscriber): void {
    this.subs.delete(sub);
  }

  /** Read without dependency tracking (internal). */
  peek(): T {
    return this._value;
  }

  markDirty(): void {
    this.dirty = true;
  }

  dispose(): void {
    this.subs.clear();
    for (const dep of this.deps) {
      dep.unsubscribe(this);
    }
    this.deps.clear();
    this.hasValue = false;
  }
}

// ---------------------------------------------------------------------------
// Scheduler
// ---------------------------------------------------------------------------

let activeTarget: ActiveTarget | null = null;
const pendingEffects = new Set<EffectNode>();
let flushQueued = false;
let ssrMode = false;

function scheduleEffect(node: EffectNode): void {
  if (node.disposed) {
    return;
  }
  pendingEffects.add(node);
  if (!flushQueued) {
    flushQueued = true;
    queueMicrotask(flushEffectsInternal);
  }
}

function flushEffectsInternal(): void {
  flushQueued = false;
  let runs = 0;
  while (pendingEffects.size > 0) {
    const node = pendingEffects.values().next().value;
    if (node === undefined) {
      break;
    }
    pendingEffects.delete(node);
    if (node.disposed) {
      continue;
    }
    if (++runs > MAX_RUNS_PER_FLUSH) {
      pendingEffects.clear();
      console.error(
        `[exo] Effect cycle detected: more than ${MAX_RUNS_PER_FLUSH} reactive updates ran in a single batch. This usually means an effect writes to state it also reads.`,
      );
      return;
    }
    try {
      node.run();
    } catch (error) {
      console.error(`[exo] Effect "${node.name}" failed:`, error);
    }
  }
}

/** Process all pending effect runs synchronously (used by tests and tooling). */
export function flushEffects(): void {
  flushEffectsInternal();
}

function safeCall(fn: CleanupFn): void {
  try {
    fn();
  } catch (error) {
    console.error('[exo] A cleanup callback failed:', error);
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Create a reactive value. Read and write it through `.value`.
 *
 * When called at the top level of a component body, the value is cached per
 * component instance in call order (like hooks), so it survives re-renders.
 */
export function state<T>(initial: T): State<T> {
  const cell = renderCell(() => new StateSignal(initial));
  return cell as State<T>;
}

/**
 * Return the render-cached cell, or create one. Used by state/memo/computed
 * so their identity is stable across re-renders of the same component.
 */
function renderCell<T>(create: () => T): T {
  if (activeTarget instanceof EffectNode && activeTarget.renderScope && !activeTarget.disposed) {
    const cache = activeTarget.renderCache;
    const index = activeTarget.renderCacheIndex;
    if (index < cache.length) {
      activeTarget.renderCacheIndex++;
      return cache[index] as T;
    }
    const created = create();
    cache[index] = created;
    activeTarget.renderCacheIndex++;
    return created;
  }
  return create();
}

/** Create an effect. `fn` runs immediately, then again when dependencies change. */
export function effect(fn: EffectCallback, options?: { name?: string }): EffectHandle {
  if (typeof fn !== 'function') {
    throw new TypeError(`[exo] effect() expects a function, received ${typeof fn}.`);
  }
  if (ssrMode && activeTarget === null) {
    // Running side effects during SSR would leak timers and subscriptions
    // into the server process, so top-level effects are disabled there.
    devWarn('effect() is ignored during server rendering.');
    return { dispose: () => {} };
  }
  const node = new EffectNode(fn, options?.name ?? (fn.name || 'anonymous'), false);
  if (activeTarget instanceof EffectNode) {
    activeTarget.adopt(node);
  }
  node.run();
  return node;
}

/**
 * Register a cleanup callback on the currently running effect (or component
 * render). Runs before the effect re-runs and when it is disposed.
 */
export function cleanup(fn: () => void): void {
  if (typeof fn !== 'function') {
    throw new TypeError(`[exo] cleanup() expects a function, received ${typeof fn}.`);
  }
  if (activeTarget instanceof EffectNode) {
    activeTarget.addCleanup(fn);
    return;
  }
  devWarn('cleanup() was called outside of an effect or component render and was ignored.');
}

/** Lazy, cached derivation. Recomputes on first read after a dependency changed. */
export function memo<T>(fn: () => T): Memo<T> {
  if (typeof fn !== 'function') {
    throw new TypeError(`[exo] memo() expects a function, received ${typeof fn}.`);
  }
  const cell = renderCell(() => {
    const node = new MemoSignal(fn);
    if (activeTarget instanceof EffectNode) {
      activeTarget.adopt(node);
    }
    return node;
  });
  return cell as Memo<T>;
}

export interface Computed<T> extends Disposable {
  get value(): T;
}

/** Eager derivation kept up to date by an internal effect. */
export function computed<T>(fn: () => T, options?: { name?: string }): Computed<T> {
  if (typeof fn !== 'function') {
    throw new TypeError(`[exo] computed() expects a function, received ${typeof fn}.`);
  }
  const cell = renderCell(() => {
    const store = new StateSignal<T>(undefined as T);
    const runner = new EffectNode(
      () => {
        store.value = fn();
      },
      options?.name ?? (fn.name || 'computed'),
      false,
    );
    if (activeTarget instanceof EffectNode) {
      activeTarget.adopt(runner);
    }
    runner.run();
    return {
      get value(): T {
        return store.value;
      },
      dispose(): void {
        runner.dispose();
      },
    };
  });
  return cell as Computed<T>;
}

// ---------------------------------------------------------------------------
// Internals used by the renderers
// ---------------------------------------------------------------------------

/**
 * Enable/disable server-render mode. While enabled, top-level `effect()`
 * calls become no-ops so SSR never schedules work on the server.
 */
export function setSSRMode(enabled: boolean): void {
  ssrMode = enabled;
}

/** @internal Create a component render scope. */
export function createRenderEffect(render: () => void, name: string): EffectNode {
  const node = new EffectNode(render, name, true);
  if (activeTarget instanceof EffectNode) {
    activeTarget.adopt(node);
  }
  return node;
}

/** @internal Run a node synchronously (component prop updates). */
export function runEffectNow(node: EffectNode): void {
  node.run();
}

/** @internal True while a render effect is executing. */
export function hasActiveScope(): boolean {
  return activeTarget !== null;
}
