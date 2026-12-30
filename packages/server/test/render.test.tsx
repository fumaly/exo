/** @jsxImportSource jango.js */

import { component, Fragment, h } from '@fumaly/jango-core';
import { renderToString } from '@fumaly/jango-server';
import { describe, expect, it, vi } from 'vitest';

describe('renderToString: elements', () => {
  it('renders simple elements', () => {
    expect(renderToString(h('p', null, 'Hello'))).toBe('<p>Hello</p>');
  });

  it('renders nested elements', () => {
    const html = renderToString(
      h('main', null, h('h1', null, 'Title'), h('p', { class: 'lead' }, 'Text')),
    );
    expect(html).toBe('<main><h1>Title</h1><p class="lead">Text</p></main>');
  });

  it('renders void elements without closing tags', () => {
    expect(renderToString(h('br'))).toBe('<br>');
    expect(renderToString(h('hr'))).toBe('<hr>');
    expect(renderToString(h('input', { type: 'text' }))).toBe('<input type="text">');
    expect(renderToString(h('img', { src: '/a.png', alt: 'A' }))).toBe(
      '<img src="/a.png" alt="A">',
    );
  });

  it('renders booleans/null/undefined children as nothing', () => {
    expect(renderToString(h('div', null, 'a', null, true, false, undefined, 'b'))).toBe(
      '<div>ab</div>',
    );
  });

  it('renders numbers as text', () => {
    expect(renderToString(h('p', null, 0, 42))).toBe('<p>042</p>');
  });

  it('renders arrays of children', () => {
    const html = renderToString(
      h('ul', null, [h('li', { key: 1 }, 'a'), h('li', { key: 2 }, 'b')]),
    );
    expect(html).toBe('<ul><li>a</li><li>b</li></ul>');
  });

  it('renders fragments', () => {
    const html = renderToString(h(Fragment, null, h('a', null, '1'), h('b', null, '2')));
    expect(html).toBe('<a>1</a><b>2</b>');
  });

  it('renders TSX', () => {
    const html = renderToString(
      <div class="app">
        <h1>Hello from jango!</h1>
        <p>Built with jango.js.</p>
      </div>,
    );
    expect(html).toBe(
      '<div class="app"><h1>Hello from jango!</h1><p>Built with jango.js.</p></div>',
    );
  });
});

describe('renderToString: attributes', () => {
  it('escapes attribute values', () => {
    expect(renderToString(h('div', { title: 'a"&<b>' }))).toBe(
      '<div title="a&quot;&amp;&lt;b&gt;"></div>',
    );
  });

  it('maps className and htmlFor', () => {
    expect(renderToString(h('div', { className: 'box' }))).toBe('<div class="box"></div>');
    expect(renderToString(h('label', { htmlFor: 'name' }))).toBe('<label for="name"></label>');
  });

  it('omits false, null and undefined attributes', () => {
    expect(renderToString(h('input', { disabled: false, readOnly: null, name: undefined }))).toBe(
      '<input>',
    );
  });

  it('renders boolean attributes with true', () => {
    expect(renderToString(h('input', { disabled: true }))).toBe('<input disabled="">');
    expect(renderToString(h('input', { required: true, readOnly: true }))).toBe(
      '<input required="" readonly="">',
    );
  });

  it('renders aria and data attributes', () => {
    expect(renderToString(h('div', { 'aria-hidden': 'true', 'data-id': 7 }))).toBe(
      '<div aria-hidden="true" data-id="7"></div>',
    );
  });

  it('serializes style objects', () => {
    expect(renderToString(h('div', { style: { marginTop: 10, color: 'red', opacity: 0.5 } }))).toBe(
      '<div style="margin-top:10px;color:red;opacity:0.5;"></div>',
    );
  });

  it('serializes style strings untouched', () => {
    expect(renderToString(h('div', { style: 'color:red' }))).toBe('<div style="color:red"></div>');
  });

  it('serializes textarea value as content', () => {
    expect(renderToString(h('textarea', { value: 'some text' }))).toBe(
      '<textarea>some text</textarea>',
    );
  });

  it('lowercases unknown attribute names but keeps data/aria as-is', () => {
    expect(renderToString(h('div', { CustomThing: 'x', 'data-Custom': 'y' }))).toBe(
      '<div customthing="x" data-Custom="y"></div>',
    );
  });
});

describe('renderToString: security', () => {
  it('escapes text content', () => {
    expect(renderToString(h('p', null, '<script>alert(1)</script>'))).toBe(
      '<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>',
    );
  });

  it('escapes quotes in attributes', () => {
    expect(renderToString(h('div', { title: '"onmouseover=alert(1)"' }))).not.toContain(
      '"onmouseover=alert(1)"',
    );
  });

  it('never serializes event handlers', () => {
    const html = renderToString(h('button', { onClick: () => {} }, 'click me'));
    expect(html).toBe('<button>click me</button>');
  });

  it('blocks javascript: URLs', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(renderToString(h('a', { href: 'javascript:alert(1)' }, 'x'))).toBe('<a>x</a>');
    expect(renderToString(h('a', { href: 'JaVa\tscript:alert(1)' }, 'x'))).toBe('<a>x</a>');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('dangerous URL'));
    warn.mockRestore();
  });

  it('blocks html data: URLs but allows image data URLs', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(renderToString(h('a', { href: 'data:text/html;base64,PHNjcg==' }, 'x'))).toBe(
      '<a>x</a>',
    );
    expect(renderToString(h('img', { src: 'data:image/png;base64,iVBOR' }))).toBe(
      '<img src="data:image/png;base64,iVBOR">',
    );
    warn.mockRestore();
  });

  it('has no raw HTML injection channel', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const html = renderToString(
      h('div', { dangerouslySetInnerHTML: { __html: '<script>alert(1)</script>' } } as never),
    );
    expect(html).toBe('<div></div>');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('dangerouslySetInnerHTML'));
    warn.mockRestore();
  });
});

describe('renderToString: components', () => {
  it('renders function components', () => {
    const Hello = component(() => h('p', null, 'Hello from jango!'));
    expect(renderToString(h(Hello))).toBe('<p>Hello from jango!</p>');
  });

  it('renders nested components', () => {
    const Inner = component(({ children }: { children?: unknown }) => h('em', null, children));
    const Outer = component(() => h(Inner, null, 'deep'));
    expect(renderToString(h(Outer))).toBe('<em>deep</em>');
  });

  it('passes props', () => {
    const Greeting = component((props: { name?: unknown }) =>
      h('p', null, `Hi ${String(props.name)}`),
    );
    expect(renderToString(h(Greeting, { name: 'jango' }))).toBe('<p>Hi jango</p>');
  });

  it('supports components returning arrays and strings', () => {
    const List = component(() => ['a', h('b', null, 'c')]);
    expect(renderToString(h(List))).toBe('a<b>c</b>');
  });

  it('renders reactive state values', () => {
    const Counter = component(() => {
      const count = { value: 3 } as { value: number };
      return h('p', null, `count: ${count.value}`);
    });
    expect(renderToString(h(Counter))).toBe('<p>count: 3</p>');
  });

  it('rejects async components with a clear error', () => {
    const Async = component((async () => h('p')) as unknown as () => ReturnType<typeof h>);
    expect(() => renderToString(h(Async))).toThrowError(/is async/);
  });

  it('is deterministic', () => {
    const App = component(() => h('div', { class: 'x' }, h('span', null, 'ok')));
    expect(renderToString(h(App))).toBe(renderToString(h(App)));
  });
});

describe('renderToString: SVG', () => {
  it('maps camelCase SVG attributes to their real names', () => {
    const html = renderToString(
      h('svg', { viewBox: '0 0 24 24', strokeWidth: 2 }, h('path', { d: 'M0 0' })),
    );
    // `viewBox` is already correct; `strokeWidth` is not an SVG attribute.
    expect(html).toBe('<svg viewBox="0 0 24 24" stroke-width="2"><path d="M0 0"></path></svg>');
  });

  it('keeps case for SVG element names and presentation attributes', () => {
    const html = renderToString(
      h(
        'svg',
        null,
        h('linearGradient', { gradientUnits: 'userSpaceOnUse' }, h('stop', { stopColor: '#fff' })),
      ),
    );
    expect(html).toBe(
      '<svg><linearGradient gradientUnits="userSpaceOnUse"><stop stop-color="#fff"></stop></linearGradient></svg>',
    );
  });

  it('maps xlinkHref and refuses javascript: URLs in SVG', () => {
    const html = renderToString(
      h(
        'svg',
        null,
        h('use', { xlinkHref: '/icons.svg#star' }),
        h('a', { href: 'javascript:alert(1)' }, 'x'),
      ),
    );
    expect(html).toBe('<svg><use xlink:href="/icons.svg#star"></use><a>x</a></svg>');
  });
});
