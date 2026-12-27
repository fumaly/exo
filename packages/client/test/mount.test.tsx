// @vitest-environment happy-dom
/** @jsxImportSource @fumaly/exo */

import {
  cleanup,
  component,
  createContext,
  Fragment,
  flushEffects,
  h,
  hydrate,
  mount,
  render,
  state,
  unmount,
  useContext,
} from '@fumaly/exo';
import { renderToString } from '@fumaly/exo/server';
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

/** Wait for microtask-scheduled effect flushes. */
function settled(): Promise<void> {
  flushEffects();
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function click(node: Element): void {
  node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
}

describe('mount', () => {
  it('renders elements into the container', () => {
    mount(h('div', { class: 'box' }, h('span', null, 'hello')), container);
    expect(container.innerHTML).toBe('<div class="box"><span>hello</span></div>');
  });

  it('accepts a component function directly', () => {
    const App = component(() => h('p', null, 'from component'));
    mount(App, container);
    expect(container.innerHTML).toBe('<p>from component</p>');
  });

  it('renders TSX', () => {
    const App = component(() => (
      <main>
        <h1>Hello</h1>
      </main>
    ));
    mount(App, container);
    expect(container.innerHTML).toBe('<main><h1>Hello</h1></main>');
  });

  it('replaces previous content', () => {
    container.innerHTML = '<p>old</p>';
    mount(h('b', null, 'new'), container);
    expect(container.innerHTML).toBe('<b>new</b>');
  });

  it('renders fragments', () => {
    mount(h(Fragment, null, h('a', null, '1'), h('b', null, '2')), container);
    expect(container.innerHTML).toBe('<a>1</a><b>2</b>');
  });

  it('renders null/boolean children as nothing', () => {
    mount(h('div', null, 'a', null, true, false, 'b'), container);
    expect(container.innerHTML).toBe('<div>ab</div>');
  });

  it('renders SVG elements', () => {
    mount(
      <svg viewBox="0 0 10 10" role="img" aria-label="test svg">
        <circle cx="5" cy="5" r="4" />
      </svg>,
      container,
    );
    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg?.namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(svg?.getAttribute('viewBox')).toBe('0 0 10 10');
  });
});

describe('props and events', () => {
  it('applies attributes', () => {
    mount(
      h('input', { type: 'text', placeholder: 'name', maxLength: 5, disabled: true }),
      container,
    );
    const input = container.querySelector('input');
    expect(input?.getAttribute('type')).toBe('text');
    expect(input?.hasAttribute('disabled')).toBe(true);
    expect(input?.getAttribute('maxlength')).toBe('5');
  });

  it('attaches event listeners', () => {
    const clicks: string[] = [];
    mount(h('button', { onClick: () => clicks.push('x') }, 'go'), container);
    click(container.querySelector('button')!);
    expect(clicks).toEqual(['x']);
  });

  it('applies style objects', () => {
    mount(h('div', { style: { marginTop: 8, opacity: 0.5 } }), container);
    const el = container.querySelector('div') as HTMLElement;
    expect(el.style.marginTop).toBe('8px');
    expect(el.style.opacity).toBe('0.5');
  });
});

describe('reactivity in the DOM', () => {
  it('updates the DOM when state changes', async () => {
    const Counter = component(() => {
      const count = state(0);
      return (
        <button type="button" onClick={() => count.value++}>
          Count: {count.value}
        </button>
      );
    });
    mount(Counter, container);
    const button = container.querySelector('button')!;
    expect(button.textContent).toBe('Count: 0');
    click(button);
    click(button);
    await settled();
    expect(button.textContent).toBe('Count: 2');
  });

  it('keeps the same DOM node across updates (no re-creation)', async () => {
    const Counter = component(() => {
      const count = state(0);
      return (
        <div class="c">
          <span>hits: {count.value}</span>
          <button type="button" onClick={() => count.value++}>
            inc
          </button>
        </div>
      );
    });
    mount(Counter, container);
    const spanBefore = container.querySelector('span');
    click(container.querySelector('button')!);
    await settled();
    const spanAfter = container.querySelector('span');
    expect(spanAfter).toBe(spanBefore);
    expect(spanAfter?.textContent).toBe('hits: 1');
  });

  it('state survives re-renders of the same component instance', async () => {
    const Toggle = component(() => {
      const count = state(10);
      const show = state(true);
      return (
        <div>
          {show.value ? <p>yes {count.value}</p> : <p>no {count.value}</p>}
          <button type="button" onClick={() => (show.value = !show.value)}>
            toggle
          </button>
          <button type="button" onClick={() => count.value++}>
            inc
          </button>
        </div>
      );
    });
    mount(Toggle, container);
    click(container.querySelectorAll('button')[1]!);
    await settled();
    expect(container.textContent).toContain('yes 11');
    click(container.querySelectorAll('button')[0]!);
    await settled();
    expect(container.textContent).toContain('no 11'); // count preserved
  });

  it('renders keyed lists that change', async () => {
    const List = component(() => {
      const items = state(['a', 'b', 'c']);
      return (
        <ul>
          {items.value.map((item) => (
            <li key={item}>{item}</li>
          ))}
          <button type="button" onClick={() => (items.value = ['c', 'a', 'd'])}>
            shuffle
          </button>
        </ul>
      );
    });
    mount(List, container);
    expect(container.querySelectorAll('li').length).toBe(3);
    const firstLiBefore = container.querySelector('li');
    click(container.querySelector('button')!);
    await settled();
    const lis = [...container.querySelectorAll('li')];
    expect(lis.map((li) => li.textContent)).toEqual(['c', 'a', 'd']);
    // keyed move keeps the "a" node identity
    expect(lis[1]?.textContent).toBe('a');
    void firstLiBefore;
  });

  it('removes and re-adds components cleanly', async () => {
    let mounted = 0;
    const Child = component(() => {
      mounted += 1;
      return <p>child</p>;
    });
    const Parent = component(() => {
      const show = state(true);
      return (
        <div>
          {show.value ? <Child /> : null}
          <button type="button" onClick={() => (show.value = false)}>
            hide
          </button>
        </div>
      );
    });
    mount(Parent, container);
    expect(container.querySelectorAll('p').length).toBe(1);
    click(container.querySelector('button')!);
    await settled();
    expect(container.querySelectorAll('p').length).toBe(0);
    expect(mounted).toBe(1);
  });
});

describe('unmount', () => {
  it('removes DOM and runs component cleanups', async () => {
    const cleanups: string[] = [];
    const Child = component(() => {
      cleanup(() => cleanups.push('child'));
      return <p>child</p>;
    });
    const Parent = component(() => {
      cleanup(() => cleanups.push('parent'));
      return (
        <div>
          <Child />
        </div>
      );
    });
    mount(Parent, container);
    expect(container.querySelectorAll('p').length).toBe(1);
    unmount(container);
    expect(container.querySelectorAll('p').length).toBe(0);
    expect(cleanups.sort()).toEqual(['child', 'parent']);
  });

  it('unmount twice is safe', () => {
    mount(h('p', null, 'x'), container);
    unmount(container);
    expect(unmount(container)).toBe(false);
  });
});

describe('render', () => {
  it('is an alias of mount for VNodes', () => {
    render(h('p', null, 'x'), container);
    expect(container.innerHTML).toBe('<p>x</p>');
  });
});

describe('hydrate', () => {
  it('hydrates server-rendered HTML without replacing nodes', () => {
    const App = component(() => (
      <div class="app">
        <h1>Title</h1>
        <p>Body text</p>
      </div>
    ));
    const html = renderToString(<App />);
    container.innerHTML = html;
    const h1Before = container.querySelector('h1');
    hydrate(App, container);
    const h1After = container.querySelector('h1');
    expect(h1After).toBe(h1Before); // same node — hydration kept it
    expect(container.innerHTML).toBe(html);
  });

  it('attaches events to server-rendered nodes and reactive state works', async () => {
    const Counter = component(() => {
      const count = state(7);
      return (
        <button type="button" onClick={() => count.value++}>
          Count: {count.value}
        </button>
      );
    });
    const html = renderToString(<Counter />);
    container.innerHTML = html;
    expect(html).toBe('<button type="button">Count: 7</button>');
    hydrate(Counter, container);
    const button = container.querySelector('button');
    expect(button).not.toBeNull();
    click(button!);
    await settled();
    expect(container.querySelector('button')?.textContent).toBe('Count: 8');
  });

  it('falls back to client rendering on mismatch', () => {
    container.innerHTML = '<section>server content</section>';
    hydrate(h('div', null, 'client'), container);
    expect(container.innerHTML).toBe('<div>client</div>');
  });

  it('mounts fresh when the container is empty', () => {
    hydrate(h('p', null, 'fresh'), container);
    expect(container.innerHTML).toBe('<p>fresh</p>');
  });

  it('removes unconsumed server nodes', () => {
    container.innerHTML = '<p>a</p><span>extra</span>';
    hydrate(h('p', null, 'a'), container);
    expect(container.innerHTML).toBe('<p>a</p>');
  });

  it('SSR output and client mount produce the same HTML', () => {
    const App = component(() => (
      <ul class="list">
        {['a', 'b'].map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    ));
    const serverHtml = renderToString(<App />);
    mount(App, container);
    expect(container.innerHTML).toBe(serverHtml);
  });
});

describe('provider chains', () => {
  it('propagates deep updates through nested context providers', async () => {
    const Outer = createContext(1, { name: 'Outer' });
    const Inner = createContext(2, { name: 'Inner' });
    const value = state(0);
    const Root = component(() => {
      return h(
        Outer.Provider,
        { value: 1 },
        h(Inner.Provider, { value: 2 }, h('p', { id: 'deep' }, String(value.value))),
      );
    });
    mount(Root, container);
    expect(container.querySelector('#deep')?.textContent).toBe('0');
    value.value = 7;
    await settled();
    expect(container.querySelector('#deep')?.textContent).toBe('7');
  });

  it('propagates deep updates through provider chains to components', async () => {
    const Outer = createContext(1, { name: 'Outer' });
    const Inner = createContext(2, { name: 'Inner' });
    const value = state(0);
    const Child = component(() => h('p', { id: 'child' }, String(value.value)));
    const Middle = component((props: { children?: unknown }) =>
      h('section', null, props.children as never),
    );
    const Root = component(() =>
      h(
        Outer.Provider,
        { value: 1 },
        h(Inner.Provider, { value: 2 }, h(Middle, null, h(Child, null))),
      ),
    );
    mount(Root, container);
    expect(container.querySelector('#child')?.textContent).toBe('0');
    value.value = 9;
    await settled();
    expect(container.querySelector('#child')?.textContent).toBe('9');
  });
});

describe('context updates', () => {
  it('updates consumers when a provider value changes', async () => {
    const Theme = createContext('light', { name: 'Theme' });
    const value = state('light');
    const Child = component(() => h('p', { id: 'theme' }, ThemeConsumer()));
    function ThemeConsumer() {
      return h('span', null, useContext(Theme));
    }
    const Root = component(() => h(Theme.Provider, { value: value.value }, h(Child, null)));
    mount(Root, container);
    expect(container.querySelector('#theme')?.textContent).toBe('light');
    value.value = 'dark';
    await settled();
    expect(container.querySelector('#theme')?.textContent).toBe('dark');
  });
});
