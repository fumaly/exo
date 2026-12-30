/**
 * jango.js reactivity: a small, independently testable dependency-tracking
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
import { devWarn } from '@fumaly/jango-shared';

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
  /** Mount hooks registered by onMount(); flushed after DOM insertion. */
  mountHooks: Array<() => void> = [];
  mountFlushed = false;
  /** Update hooks registered by onUpdate(); flushed after each re-render. */
  updateHooks: Array<() => void> = [];
  /** How many times this effect body has run. */
  runCount = 0;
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
    pendingMountEffects.delete(this);
    this.mountHooks = [];
    this.updateHooks = [];
    this.runCleanups();
    this.disposeOwned();
    if (this.renderScope) {
      this.disposeRenderCache();
    }
    this.detachDeps();
  }

  /**
   * Render-scoped cells created by state/memo/computed survive re-renders but
   * must be released on unmount. Only cells that subscribe to other signals
   * (memos and computeds) hold references, so only those need disposal.
   */
  private disposeRenderCache(): void {
    const cache = this.renderCache;
    this.renderCache = [];
    for (const cell of cache) {
      const disposable = cell as { dispose?: () => void };
      if (typeof disposable?.dispose === 'function') {
        disposable.dispose();
      }
    }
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
    // onUpdate() callbacks registered during the previous render run after
    // this render commits; callbacks registered now wait for the next one.
    let updateHooks: Array<() => void> = [];
    if (this.renderScope) {
      updateHooks = this.updateHooks;
      this.updateHooks = [];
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
      this.runCount += 1;
      if (this.renderScope) {
        this.flushUpdateHooks(updateHooks);
      }
    }
  }

  private flushUpdateHooks(hooks: Array<() => void>): void {
    for (const hook of hooks) {
      try {
        hook();
      } catch (error) {
        console.error('[jango] onUpdate() callback failed:', error);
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
    // Drop dependencies of the previous computation first: a conditional
    // derivation must not stay subscribed to values it no longer reads.
    this.detachDeps();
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

  private detachDeps(): void {
    for (const dep of this.deps) {
      dep.unsubscribe(this);
    }
    this.deps.clear();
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
    this.detachDeps();
    this.hasValue = false;
  }
}

// ---------------------------------------------------------------------------
// Scheduler
// ---------------------------------------------------------------------------

let activeTarget: ActiveTarget | null = null;
const pendingEffects = new Set<EffectNode>();
const pendingMountEffects = new Set<EffectNode>();
let flushQueued = false;
let batchDepth = 0;
/**
 * Server-render depth. A counter (not a boolean) so concurrent async
 * `renderPageToString()` calls cannot switch SSR mode off for each other.
 */
let ssrDepth = 0;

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
  if (batchDepth > 0) {
    return;
  }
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
        `[jango] Effect cycle detected: more than ${MAX_RUNS_PER_FLUSH} reactive updates ran in a single batch. This usually means an effect writes to state it also reads.`,
      );
      return;
    }
    try {
      node.run();
    } catch (error) {
      console.error(`[jango] Effect "${node.name}" failed:`, error);
    }
  }
  if (!flushingMounts) {
    flushingMounts = true;
    try {
      flushMountHooks();
    } finally {
      flushingMounts = false;
    }
  }
}

let flushingMounts = false;

/** Process all pending effect runs synchronously (used by tests and tooling). */
export function flushEffects(): void {
  if (batchDepth > 0) {
    return;
  }
  flushEffectsInternal();
}

/**
 * Group reactive writes so dependent effects run once at the end.
 *
 * ```ts
 * batch(() => { count.value = 1; name.value = 'jango'; });
 * ```
 */
export function batch<T>(fn: () => T): T {
  if (typeof fn !== 'function') {
    throw new TypeError(`[jango] batch() expects a function, received ${typeof fn}.`);
  }
  batchDepth += 1;
  try {
    return fn();
  } finally {
    batchDepth -= 1;
    if (batchDepth === 0) {
      flushEffectsInternal();
    }
  }
}

/**
 * Read reactive values without subscribing the current effect to them.
 * Useful when an effect needs a value but must not re-run for it.
 */
export function untrack<T>(fn: () => T): T {
  if (typeof fn !== 'function') {
    throw new TypeError(`[jango] untrack() expects a function, received ${typeof fn}.`);
  }
  const previous = activeTarget;
  activeTarget = null;
  try {
    return fn();
  } finally {
    activeTarget = previous;
  }
}

/** True while the process is rendering on the server. */
export function isSSRMode(): boolean {
  return ssrDepth > 0;
}

/** @internal Register a mount hook on the active render effect. */
export function queueMountHook(fn: () => void): void {
  if (activeTarget instanceof EffectNode) {
    activeTarget.mountHooks.push(fn);
    pendingMountEffects.add(activeTarget);
    return;
  }
  if (isSSRMode()) {
    return;
  }
  devWarn('onMount() was called outside of a component render and was ignored.');
}

/**
 * Run mount hooks for effects created since the last flush. Renderers call
 * this once the subtree is attached to the DOM.
 */
export function flushMountHooks(): void {
  if (pendingMountEffects.size === 0) {
    return;
  }
  const nodes = [...pendingMountEffects];
  pendingMountEffects.clear();
  for (const node of nodes) {
    if (node.disposed || node.mountFlushed) {
      continue;
    }
    node.mountFlushed = true;
    const hooks = node.mountHooks;
    node.mountHooks = [];
    for (const hook of hooks) {
      try {
        hook();
      } catch (error) {
        console.error('[jango] onMount() callback failed:', error);
      }
    }
  }
}

function safeCall(fn: CleanupFn): void {
  try {
    fn();
  } catch (error) {
    console.error('[jango] A cleanup callback failed:', error);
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

/** Alias of `state()`; both names describe the same primitive. */
export const signal = state;

export type Signal<T> = State<T>;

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
    throw new TypeError(`[jango] effect() expects a function, received ${typeof fn}.`);
  }
  if (isSSRMode() && activeTarget === null) {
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
    throw new TypeError(`[jango] cleanup() expects a function, received ${typeof fn}.`);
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
    throw new TypeError(`[jango] memo() expects a function, received ${typeof fn}.`);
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
    throw new TypeError(`[jango] computed() expects a function, received ${typeof fn}.`);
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
 *
 * Internal renderers use `beginSSR()`/`endSSR()` so nested renders are
 * reference counted; this setter is kept for tools and tests.
 */
export function setSSRMode(enabled: boolean): void {
  ssrDepth = enabled ? 1 : 0;
}

/** @internal Enter server-render mode (reference counted). */
export function beginSSR(): void {
  ssrDepth += 1;
}

/** @internal Leave server-render mode (reference counted). */
export function endSSR(): void {
  if (ssrDepth > 0) {
    ssrDepth -= 1;
  }
}

/**
 * Register an `onUpdate()` callback on the active component render effect.
 * The callback runs after the next re-render of that component.
 */
export function queueUpdateHook(fn: () => void): void {
  if (activeTarget instanceof EffectNode && activeTarget.renderScope) {
    activeTarget.updateHooks.push(fn);
    return;
  }
  if (isSSRMode()) {
    return;
  }
  devWarn('onUpdate() was called outside of a component render and was ignored.');
}

/** @internal Create a component render scope. */
export function createRenderEffect(
  render: () => void,
  name: string,
  options: { adopt?: boolean } = {},
): EffectNode {
  const node = new EffectNode(render, name, true);
  // A component's own render effect outlives its parent's render. Effects
  // created inside the component body are adopted by it instead.
  if (options.adopt !== false && activeTarget instanceof EffectNode) {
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
