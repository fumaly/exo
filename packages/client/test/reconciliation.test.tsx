// @vitest-environment happy-dom
/** @jsxImportSource @fumaly/exo */

/**
 * Regression tests for the DOM renderer. Each case reproduced a defect in
 * v0.2.0 before the fix: keyed component moves, multi-root ordering, and the
 * `onUpdate` lifecycle hook never firing.
 */

import { component, flushEffects, mount, onUpdate, state, unmount } from '@fumaly/exo';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

let container: HTMLElement;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
});

afterEach(() => {
  unmount(container);
  container.remove();
});

async function settled(): Promise<void> {
  flushEffects();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

const Item = component((props: { id: number }) => <li class="item">item-{props.id}</li>);

describe('keyed children', () => {
  it('moves component children when the key order changes', async () => {
    const order = state([1, 2, 3]);
    const List = component(() => (
      <ul>
        {order.value.map((id) => (
          <Item key={id} id={id} />
        ))}
      </ul>
    ));
    mount(List, container);
    const firstItem = container.querySelector('li');

    order.value = [3, 1, 2];
    await settled();

    expect(container.textContent).toBe('item-3item-1item-2');
    // The keyed instances are moved, not recreated.
    expect(container.querySelectorAll('li')[1]).toBe(firstItem);
  });

  it('keeps element children in order when keys move', async () => {
    const order = state(['a', 'b', 'c']);
    const List = component(() => (
      <ul>
        {order.value.map((id) => (
          <li key={id}>{id}</li>
        ))}
      </ul>
    ));
    mount(List, container);
    order.value = ['c', 'b', 'a'];
    await settled();
    expect(container.textContent).toBe('cba');
  });

  it('preserves multi-root component output in order', async () => {
    const order = state([1, 2]);
    const Pair = component((props: { id: number }) => (
      <>
        <dt>{`t${props.id}`}</dt>
        <dd>{`d${props.id}`}</dd>
      </>
    ));
    const List = component(() => (
      <dl>
        {order.value.map((id) => (
          <Pair key={id} id={id} />
        ))}
      </dl>
    ));
    mount(List, container);
    order.value = [2, 1];
    await settled();
    expect(container.textContent).toBe('t2d2t1d1');
  });

  it('appends new keyed components in the right position', async () => {
    const order = state([1, 3]);
    const List = component(() => (
      <ul>
        {order.value.map((id) => (
          <Item key={id} id={id} />
        ))}
      </ul>
    ));
    mount(List, container);
    order.value = [1, 2, 3];
    await settled();
    expect(container.textContent).toBe('item-1item-2item-3');
  });
});

describe('unkeyed children', () => {
  it('patches by position when the list content changes', async () => {
    const order = state([1, 2, 3]);
    const List = component(() => (
      <ul>
        {order.value.map((id) => (
          <li>{`v${id}`}</li>
        ))}
      </ul>
    ));
    mount(List, container);
    order.value = [3, 1];
    await settled();
    expect(container.textContent).toBe('v3v1');
  });
});

describe('onUpdate', () => {
  it('runs after each re-render and skips the first render', async () => {
    const count = state(0);
    const calls: number[] = [];
    const Counter = component(() => {
      onUpdate(() => calls.push(count.value));
      return <p>{count.value}</p>;
    });
    mount(Counter, container);
    expect(calls).toEqual([]);

    count.value = 1;
    await settled();
    expect(calls).toEqual([1]);

    count.value = 2;
    await settled();
    expect(calls).toEqual([1, 2]);
  });

  it('stops running after unmount', async () => {
    const count = state(0);
    const calls: number[] = [];
    const Counter = component(() => {
      onUpdate(() => calls.push(count.value));
      return <p>{count.value}</p>;
    });
    mount(Counter, container);
    count.value = 1;
    await settled();
    unmount(container);
    count.value = 2;
    await settled();
    expect(calls).toEqual([1]);
  });

  it('reports callback errors without breaking the render', async () => {
    const errors: unknown[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => {
      errors.push(args[0]);
    };
    try {
      const count = state(0);
      const Counter = component(() => {
        onUpdate(() => {
          throw new Error('boom');
        });
        return <p>{count.value}</p>;
      });
      mount(Counter, container);
      count.value = 1;
      await settled();
      expect(container.textContent).toBe('1');
      expect(errors.join(' ')).toContain('onUpdate() callback failed');
    } finally {
      console.error = original;
    }
  });
});
