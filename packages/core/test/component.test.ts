import { component, getComponentName, h, isJangoComponent } from '@fumaly/jango-core';
import { Fragment, type VNode } from '@fumaly/jango-shared';
import { describe, expect, it, vi } from 'vitest';

describe('component()', () => {
  it('returns a callable component', () => {
    const Hello = component(() => h('p', null, 'Hello'));
    const node = Hello({}) as VNode;
    expect(node.type).toBe('p');
    expect(node.children[0]?.props.nodeValue).toBe('Hello');
  });

  it('marks the function as a Jango component', () => {
    const Hello = component(() => h('p'));
    expect(isJangoComponent(Hello)).toBe(true);
    expect(
      isJangoComponent(function Plain() {
        return h('p');
      }),
    ).toBe(false);
  });

  it('keeps a display name', () => {
    const Named = component(function Named() {
      return h('p');
    });
    expect(Named.displayName).toBe('Named');
    expect(getComponentName(Named)).toBe('Named');
    expect(getComponentName(() => h('p'))).toBe('Anonymous');
  });

  it('supports an explicit name', () => {
    const Named = component(() => h('p'), { name: 'Custom' });
    expect(Named.displayName).toBe('Custom');
  });

  it('rejects non-function input', () => {
    expect(() => component(42 as never)).toThrowError(TypeError);
  });

  it('ordinary function components also work as vnode types', () => {
    function Plain(_props: Record<string, unknown>) {
      return h('span', null, 'ok');
    }
    const el = h(Plain);
    expect(el.type).toBe(Plain);
    const rendered = Plain({}) as VNode;
    expect(rendered.type).toBe('span');
  });

  it('components compose with fragments and arrays', () => {
    const List = component(() =>
      h(Fragment, null, [h('li', { key: 1 }, 'one'), h('li', { key: 2 }, 'two')]),
    );
    const node = List({}) as VNode;
    expect(node.type).toBe(Fragment);
    expect(node.children).toHaveLength(2);
  });

  it('receives props including children', () => {
    const echo = component((props: { children?: unknown[] }) => h('div', null, props.children));
    const node = echo({ children: [h('b', null, 'bold')] }) as VNode;
    expect(node.children[0]?.type).toBe('b');
  });
});

describe('getComponentName', () => {
  it('falls back gracefully', () => {
    expect(getComponentName(null)).toBe('Unknown');
    expect(getComponentName(42)).toBe('Unknown');
  });
});

describe('development warnings', () => {
  it('warns when a ref prop is used', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    h('div', { ref: 'x' } as never);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('The "ref" prop is not supported'));
    warn.mockRestore();
  });

  it('warns when dangerouslySetInnerHTML is used', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    h('div', { dangerouslySetInnerHTML: { __html: '<b>x</b>' } });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('dangerouslySetInnerHTML is intentionally not supported'),
    );
    warn.mockRestore();
  });
});
