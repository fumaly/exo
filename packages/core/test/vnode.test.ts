import {
  createElement,
  Fragment,
  h,
  isValidElement,
  normalizeChildren,
  Text,
} from '@fumaly/jango-core';
import { VNode } from '@fumaly/jango-shared';
import { describe, expect, it } from 'vitest';

describe('createElement', () => {
  it('creates an element vnode with rest children', () => {
    const node = createElement('div', { id: 'a' }, 'one', 'two');
    expect(node.type).toBe('div');
    expect(node.props).toEqual({ id: 'a' });
    expect(node.key).toBeNull();
    expect(node.children).toHaveLength(2);
    expect(node.children[0]?.type).toBe(Text);
    expect(node.children[0]?.props.nodeValue).toBe('one');
  });

  it('extracts the key from props', () => {
    const node = createElement('li', { key: 'a' });
    expect(node.key).toBe('a');
    expect(node.props).not.toHaveProperty('key');
  });

  it('accepts children via props.children', () => {
    const node = createElement('ul', { children: ['a', 'b'] });
    expect(node.children).toHaveLength(2);
    expect(node.props).not.toHaveProperty('children');
  });

  it('rest children take precedence over props.children', () => {
    const node = createElement('ul', { children: 'from-props' }, 'rest');
    expect(node.children).toHaveLength(1);
    expect(node.children[0]?.props.nodeValue).toBe('rest');
  });

  it('creates fragments', () => {
    const node = createElement(Fragment, null, 'a', 'b');
    expect(node.type).toBe(Fragment);
    expect(node.children).toHaveLength(2);
  });

  it('h is an alias of createElement', () => {
    expect(h('div')).toEqual(createElement('div'));
  });
});

describe('child normalization', () => {
  it('drops null, undefined and booleans', () => {
    const node = h('div', null, 'a', null, 'b', undefined, true, false, 'c');
    expect(node.children).toHaveLength(3);
  });

  it('converts strings and numbers to text nodes', () => {
    const node = h('div', null, 'text', 42, 0);
    expect(node.children.map((c) => c.props.nodeValue)).toEqual(['text', '42', '0']);
  });

  it('flattens nested arrays deeply', () => {
    const node = h('div', null, ['a', ['b', ['c']]]);
    expect(node.children.map((c) => c.props.nodeValue)).toEqual(['a', 'b', 'c']);
  });

  it('keeps existing VNodes untouched', () => {
    const child = h('span');
    const node = h('div', null, child);
    expect(node.children[0]).toBe(child);
  });

  it('normalizeChildren returns an empty array for nothing', () => {
    expect(normalizeChildren(null)).toEqual([]);
    expect(normalizeChildren(undefined)).toEqual([]);
    expect(normalizeChildren([null, false])).toEqual([]);
  });

  it('preserves keys on child elements', () => {
    const node = h('ul', null, h('li', { key: 'one' }), h('li', { key: 'two' }));
    expect(node.children.map((c) => c.key)).toEqual(['one', 'two']);
  });
});

describe('isValidElement', () => {
  it('recognizes VNodes', () => {
    expect(isValidElement(h('div'))).toBe(true);
    expect(isValidElement('div')).toBe(false);
    expect(isValidElement(null)).toBe(false);
  });

  it('VNode is a real class instance', () => {
    expect(h('div')).toBeInstanceOf(VNode);
  });
});
