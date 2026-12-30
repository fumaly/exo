import { batch, cleanup, computed, effect, flushEffects, memo, state } from '@fumaly/jango-core';
import { describe, expect, it, vi } from 'vitest';

describe('state', () => {
  it('reads and writes values', () => {
    const count = state(0);
    expect(count.value).toBe(0);
    count.value = 5;
    expect(count.value).toBe(5);
  });

  it('uses Object.is semantics for assignment', () => {
    const count = state(1);
    count.value = 1; // no-op
    expect(count.value).toBe(1);
  });

  it('value++ works (the documented counter pattern)', () => {
    const count = state(0);
    count.value++;
    count.value++;
    expect(count.value).toBe(2);
  });
});

describe('effect', () => {
  it('runs immediately once', () => {
    const runs: number[] = [];
    const s = state(0);
    effect(() => {
      runs.push(s.value);
    });
    expect(runs).toEqual([0]);
  });

  it('re-runs when a read dependency changes', async () => {
    const s = state(1);
    const runs: number[] = [];
    effect(() => {
      runs.push(s.value);
    });
    s.value = 2;
    s.value = 3;
    await flushAndWait();
    expect(runs).toEqual([1, 3]); // batched: intermediate 2 coalesced
  });

  it('does not re-run when the value is set to the same value', async () => {
    const s = state(1);
    let runs = 0;
    effect(() => {
      void s.value;
      runs += 1;
    });
    s.value = 1;
    await flushAndWait();
    expect(runs).toBe(1);
  });

  it('tracks only the dependencies actually read', async () => {
    const a = state(0);
    const b = state(0);
    const runs: number[] = [];
    effect(() => {
      runs.push(a.value);
    });
    b.value = 99;
    await flushAndWait();
    expect(runs).toEqual([0]); // b is not a dependency
  });

  it('re-runs only once for multiple same-tick writes', async () => {
    const a = state(0);
    let runs = 0;
    effect(() => {
      void a.value;
      runs += 1;
    });
    a.value = 1;
    a.value = 2;
    a.value = 3;
    await flushAndWait();
    expect(runs).toBe(2);
  });

  it('accepts a returned cleanup function', async () => {
    const s = state(0);
    const log: string[] = [];
    effect(() => {
      log.push(`run:${s.value}`);
      return () => {
        log.push('cleanup');
      };
    });
    s.value = 1;
    await flushAndWait();
    expect(log).toEqual(['run:0', 'cleanup', 'run:1']);
  });

  it('disposes cleanly', async () => {
    const s = state(0);
    let runs = 0;
    const handle = effect(() => {
      void s.value;
      runs += 1;
    });
    handle.dispose();
    s.value = 5;
    await flushAndWait();
    expect(runs).toBe(1);
  });

  it('guards against uncontrolled recursive effects', async () => {
    const s = state(0);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    effect(() => {
      s.value += 1; // writes what it reads: cycle
    });
    await flushAndWait();
    expect(error).toHaveBeenCalledWith(expect.stringContaining('Effect cycle detected'));
    error.mockRestore();
  });

  it('rejects non-function input', () => {
    expect(() => effect(42 as never)).toThrowError(TypeError);
  });
});

describe('cleanup', () => {
  it('runs before the next effect execution', async () => {
    const s = state(0);
    const log: string[] = [];
    effect(() => {
      void s.value;
      cleanup(() => log.push('dispose'));
    });
    s.value = 1;
    await flushAndWait();
    expect(log).toEqual(['dispose']);
  });

  it('runs on effect disposal', async () => {
    const log: string[] = [];
    const handle = effect(() => {
      cleanup(() => log.push('dispose'));
    });
    handle.dispose();
    expect(log).toEqual(['dispose']);
  });

  it('warns outside of an effect', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    cleanup(() => {});
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('outside of an effect'));
    warn.mockRestore();
  });
});

describe('memo', () => {
  it('computes lazily and caches', () => {
    const s = state(1);
    let calls = 0;
    const doubled = memo(() => {
      calls += 1;
      return s.value * 2;
    });
    expect(calls).toBe(0); // not computed yet
    expect(doubled.value).toBe(2);
    expect(doubled.value).toBe(2);
    expect(calls).toBe(1);
  });

  it('recomputes after a dependency change', async () => {
    const s = state(1);
    const doubled = memo(() => s.value * 2);
    expect(doubled.value).toBe(2);
    s.value = 10;
    await flushAndWait();
    expect(doubled.value).toBe(20);
  });

  it('memo updates effects that read it', async () => {
    const s = state(1);
    const doubled = memo(() => s.value * 2);
    const seen: number[] = [];
    effect(() => {
      seen.push(doubled.value);
    });
    s.value = 5;
    await flushAndWait();
    expect(seen).toEqual([2, 10]);
  });

  it('does not recompute when nothing changed', async () => {
    const s = state(1);
    let calls = 0;
    const m = memo(() => {
      calls += 1;
      return s.value;
    });
    effect(() => {
      void m.value;
    });
    s.value = 1; // same value, no notify
    await flushAndWait();
    expect(calls).toBe(1);
  });
});

describe('computed', () => {
  it('computes eagerly on creation', () => {
    const s = state(2);
    let calls = 0;
    const c = computed(() => {
      calls += 1;
      return s.value * 10;
    });
    expect(calls).toBe(1);
    expect(c.value).toBe(20);
    expect(c.value).toBe(20);
    expect(calls).toBe(1); // cached
  });

  it('stays up to date when dependencies change', async () => {
    const s = state(2);
    const c = computed(() => s.value * 10);
    s.value = 3;
    await flushAndWait();
    expect(c.value).toBe(30);
  });

  it('supports disposal', async () => {
    const s = state(2);
    const c = computed(() => s.value * 10);
    c.dispose();
    s.value = 3;
    await flushAndWait();
    expect(c.value).toBe(20); // internal effect disposed: no update
  });
});

describe('flushEffects', () => {
  it('processes pending runs synchronously', () => {
    const s = state(0);
    let seen: number[] = [];
    effect(() => {
      seen.push(s.value);
    });
    s.value = 9;
    flushEffects();
    expect(seen).toEqual([0, 9]);
    seen = [];
  });
});

describe('dependency cleanup', () => {
  it('memo unsubscribes from dependencies it stopped reading', async () => {
    const useA = state(true);
    const a = state(1);
    const b = state(10);
    let runs = 0;
    const picked = memo(() => {
      runs += 1;
      return useA.value ? a.value : b.value;
    });
    expect(picked.value).toBe(1);
    useA.value = false;
    await flushAndWait();
    expect(picked.value).toBe(10);
    const runsAfterSwitch = runs;
    a.value = 5;
    await flushAndWait();
    expect(picked.value).toBe(10);
    expect(runs).toBe(runsAfterSwitch);
    b.value = 11;
    await flushAndWait();
    expect(picked.value).toBe(11);
  });

  it('computed unsubscribes from dependencies it stopped reading', async () => {
    const useA = state(true);
    const a = state(1);
    const b = state(10);
    const picked = computed(() => (useA.value ? a.value : b.value));
    let runs = 0;
    const tracker = computed(() => {
      runs += 1;
      return picked.value;
    });
    useA.value = false;
    await flushAndWait();
    expect(tracker.value).toBe(10);
    const runsAfterSwitch = runs;
    a.value = 99;
    await flushAndWait();
    expect(tracker.value).toBe(10);
    expect(runs).toBe(runsAfterSwitch);
  });

  it('an effect drops dependencies from a previous run', async () => {
    const useA = state(true);
    const a = state(1);
    const b = state(10);
    const seen: number[] = [];
    effect(() => {
      seen.push(useA.value ? a.value : b.value);
    });
    useA.value = false;
    await flushAndWait();
    a.value = 42;
    await flushAndWait();
    expect(seen).toEqual([1, 10]);
  });

  it('handles thousands of updates without leaking dependencies', async () => {
    const counter = state(0);
    let runs = 0;
    const derived = memo(() => {
      runs += 1;
      return counter.value * 2;
    });
    effect(() => {
      void derived.value;
    });
    for (let i = 1; i <= 2000; i += 1) {
      counter.value = i;
    }
    await flushAndWait();
    expect(derived.value).toBe(4000);
    expect(runs).toBeLessThanOrEqual(2001);
  });

  it('nested effects are disposed with their owner', async () => {
    const outer = state(0);
    const inner = state(0);
    let innerRuns = 0;
    const handle = effect(() => {
      void outer.value;
      effect(() => {
        void inner.value;
        innerRuns += 1;
      });
    });
    await flushAndWait();
    const before = innerRuns;
    handle.dispose();
    inner.value = 5;
    await flushAndWait();
    expect(innerRuns).toBe(before);
  });

  it('nested batch calls flush once', async () => {
    const a = state(0);
    const b = state(0);
    let runs = 0;
    effect(() => {
      void a.value;
      void b.value;
      runs += 1;
    });
    batch(() => {
      a.value = 1;
      batch(() => {
        b.value = 2;
      });
      a.value = 3;
    });
    await flushAndWait();
    expect(runs).toBe(2);
  });

  it('computed chains update in order', async () => {
    const base = state(1);
    const doubled = computed(() => base.value * 2);
    const plus = computed(() => doubled.value + 1);
    expect(plus.value).toBe(3);
    base.value = 5;
    await flushAndWait();
    expect(doubled.value).toBe(10);
    expect(plus.value).toBe(11);
  });
});

/** Await a microtask tick so queued effect flushes run. */
function flushAndWait(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}
