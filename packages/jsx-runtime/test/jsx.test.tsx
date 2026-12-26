/** @jsxImportSource @fumaly/exo */

import type { VNode } from '@fumaly/exo';
// Imports resolve through the vitest alias to the source runtime, the same
// names a user's compiled TSX would import.
import { component, Fragment } from '@fumaly/exo';
import { jsxDEV } from '@fumaly/exo/jsx-dev-runtime';
import { jsx, jsxs } from '@fumaly/exo/jsx-runtime';
import { describe, expect, it, vi } from 'vitest';

describe('jsx', () => {
  it('creates an element with children from props', () => {
    const node = jsx('div', { id: 'a', children: 'hi' });
    expect(node.type).toBe('div');
    expect(node.props.id).toBe('a');
    expect(node.children[0]?.props.nodeValue).toBe('hi');
  });

  it('accepts a key argument', () => {
    const node = jsx('li', { children: 'x' }, 'k');
    expect(node.key).toBe('k');
    expect(node.props).not.toHaveProperty('key');
  });

  it('supports multiple children through jsxs', () => {
    const node = jsxs('ul', {
      children: [jsx('li', { children: 'one' }, 'a'), jsx('li', { children: 'two' }, 'b')],
    });
    expect(node.children).toHaveLength(2);
    expect(node.children.map((child) => child.key)).toEqual(['a', 'b']);
  });

  it('normalizes nested arrays and null', () => {
    const node = jsxs('div', { children: ['a', ['b'], null, true, 'c'] });
    expect(node.children.map((child) => child.props.nodeValue)).toEqual(['a', 'b', 'c']);
  });

  it('fragments work', () => {
    const node = jsxs(Fragment, { children: ['x', 'y'] });
    expect(node.type).toBe(Fragment);
    expect(node.children).toHaveLength(2);
  });

  it('function components can be the type', () => {
    const Hello = component(() => jsx('p', { children: 'hello' }));
    const node = jsx(Hello, { greeting: 'hi' });
    expect(node.type).toBe(Hello);
    expect(node.props.greeting).toBe('hi');
  });

  it('rejects invalid element types', () => {
    expect(() => jsx(undefined as never, {})).toThrowError(/Invalid JSX element type/);
    expect(() => jsx(null as never, {})).toThrowError(/Invalid JSX element type/);
    expect(() => jsx(42 as never, {})).toThrowError(/Invalid JSX element type/);
  });
});

describe('jsxDEV', () => {
  it('creates the same nodes as jsx', () => {
    const node = jsxDEV('div', { children: 'hi' }, null, true);
    expect(node.type).toBe('div');
    expect(node.children[0]?.props.nodeValue).toBe('hi');
  });

  it('reports the source location on invalid types', () => {
    expect(() =>
      jsxDEV(null as never, {}, null, false, { fileName: 'App.tsx', lineNumber: 3 }),
    ).toThrowError(/App\.tsx:3/);
  });

  it('warns about duplicate keys in static children', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    jsxDEV(
      'ul',
      {
        children: [jsx('li', { children: 'a' }, 'dup'), jsx('li', { children: 'b' }, 'dup')],
      },
      null,
      true,
      { fileName: 'List.tsx' },
    );
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Duplicate key "dup"'));
    warn.mockRestore();
  });
});

describe('TSX compilation', () => {
  it('compiled TSX produces the same nodes as jsx()', () => {
    const node = (
      <div class="app">
        <h1>Welcome</h1>
        <p>
          {'count: '}
          {42}
        </p>
      </div>
    ) as VNode;
    expect(node.type).toBe('div');
    expect(node.props.class).toBe('app');
    expect(node.children).toHaveLength(2);
    expect(node.children[0]?.type).toBe('h1');
    const p = node.children[1];
    expect(p?.children.map((child) => child.props.nodeValue)).toEqual(['count: ', '42']);
  });

  it('fragments in TSX work', () => {
    const node = (
      <>
        <span>a</span>
        <span>b</span>
      </>
    ) as VNode;
    expect(node.type).toBe(Fragment);
    expect(node.children).toHaveLength(2);
  });

  it('component composition in TSX works', () => {
    const Badge = component(({ children }: { children?: unknown }) => (
      <span class="badge">{children}</span>
    ));
    const node = (<Badge>{'new'}</Badge>) as VNode;
    expect(node.type).toBe(Badge);
    const out = Badge({ children: node.children }) as VNode;
    expect(out.props.class).toBe('badge');
  });
});
