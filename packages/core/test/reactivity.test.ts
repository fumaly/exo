import { cleanup, computed, effect, flushEffects, memo, state } from '@fumaly/exo-core';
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

/** Await a microtask tick so queued effect flushes run. */
function flushAndWait(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}
