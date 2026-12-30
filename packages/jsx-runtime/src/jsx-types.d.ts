/** JSX type declarations for the jango.js automatic JSX runtime. */
import type { RenderResult } from '@fumaly/jango-shared';

type EventHandler<E extends Event = Event> = (event: E) => void;

/** Common event handler props (names follow the `onClick` convention). */
export interface JangoEventHandlers {
  onClick?: EventHandler<MouseEvent>;
  onDblClick?: EventHandler<MouseEvent>;
  onMouseDown?: EventHandler<MouseEvent>;
  onMouseUp?: EventHandler<MouseEvent>;
  onMouseMove?: EventHandler<MouseEvent>;
  onMouseEnter?: EventHandler<MouseEvent>;
  onMouseLeave?: EventHandler<MouseEvent>;
  onKeyDown?: EventHandler<KeyboardEvent>;
  onKeyUp?: EventHandler<KeyboardEvent>;
  onInput?: EventHandler<Event>;
  onChange?: EventHandler<Event>;
  onFocus?: EventHandler<FocusEvent>;
  onBlur?: EventHandler<FocusEvent>;
  onSubmit?: EventHandler<SubmitEvent>;
  onReset?: EventHandler<Event>;
  onWheel?: EventHandler<WheelEvent>;
  onScroll?: EventHandler<Event>;
  onLoad?: EventHandler<Event>;
  onError?: EventHandler<Event>;
  onAuxClick?: EventHandler<MouseEvent>;
  onContextMenu?: EventHandler<MouseEvent>;
  onDragStart?: EventHandler<DragEvent>;
  onDragOver?: EventHandler<DragEvent>;
  onDrop?: EventHandler<DragEvent>;
  onPointerDown?: EventHandler<PointerEvent>;
  onPointerUp?: EventHandler<PointerEvent>;
  onPointerMove?: EventHandler<PointerEvent>;
  onAnimationStart?: EventHandler<AnimationEvent>;
  onAnimationEnd?: EventHandler<AnimationEvent>;
  onTransitionEnd?: EventHandler<TransitionEvent>;
  onKeyPress?: EventHandler<KeyboardEvent>;
  onTouchStart?: EventHandler<TouchEvent>;
  onTouchMove?: EventHandler<TouchEvent>;
  onTouchEnd?: EventHandler<TouchEvent>;
}

/** Inline style objects. camelCase keys are converted to kebab-case CSS properties. */
export interface JangoCSSProperties {
  [property: string]: string | number | undefined;
}

/** Attributes accepted by every HTML element. */
export interface JangoHTMLAttributes extends JangoEventHandlers {
  class?: string;
  className?: string;
  id?: string;
  title?: string;
  style?: JangoCSSProperties | string;
  key?: string | number;
  role?: string;
  hidden?: boolean | 'hidden' | 'until-found';
  dir?: string;
  lang?: string;
  tabIndex?: number;
  accessKey?: string;
  draggable?: boolean;
  contentEditable?: boolean | 'inherit';
  spellcheck?: boolean;
  inputMode?: 'none' | 'text' | 'tel' | 'url' | 'email' | 'numeric' | 'decimal' | 'search';
  [ariaOrData: string]: unknown;
}

export interface JangoAnchorAttributes extends JangoHTMLAttributes {
  href?: string;
  target?: string;
  rel?: string;
  download?: string | boolean;
  hreflang?: string;
}

export interface JangoMediaAttributes extends JangoHTMLAttributes {
  src?: string;
  alt?: string;
  width?: number | string;
  height?: number | string;
  loading?: 'eager' | 'lazy';
  crossOrigin?: 'anonymous' | 'use-credentials';
  srcset?: string;
  sizes?: string;
}

export interface JangoInputAttributes extends JangoHTMLAttributes {
  type?: string;
  value?: string | number | readonly string[];
  defaultValue?: string | number;
  checked?: boolean;
  disabled?: boolean;
  name?: string;
  placeholder?: string;
  readOnly?: boolean;
  required?: boolean;
  maxLength?: number;
  minLength?: number;
  min?: string | number;
  max?: string | number;
  step?: string | number;
  pattern?: string;
  multiple?: boolean;
  accept?: string;
  autoComplete?: string;
  autoFocus?: boolean;
  form?: string;
  list?: string;
}

export interface JangoFormAttributes extends JangoHTMLAttributes {
  action?: string;
  method?: string;
  name?: string;
  noValidate?: boolean;
  target?: string;
  encType?: string;
}

export interface JangoTextareaAttributes extends JangoHTMLAttributes {
  value?: string;
  rows?: number;
  cols?: number;
  placeholder?: string;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  maxLength?: number;
  name?: string;
}

export interface JangoSelectAttributes extends JangoHTMLAttributes {
  value?: string;
  multiple?: boolean;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  size?: number;
}

export interface JangoOptionAttributes extends JangoHTMLAttributes {
  value?: string;
  selected?: boolean;
  disabled?: boolean;
  label?: string;
}

export interface JangoListAttributes extends JangoHTMLAttributes {
  start?: number;
  reversed?: boolean;
}

export interface JangoTableAttributes extends JangoHTMLAttributes {
  colSpan?: number;
  rowSpan?: number;
  headers?: string;
  scope?: string;
}

export interface JangoScriptAttributes extends JangoHTMLAttributes {
  src?: string;
  async?: boolean;
  defer?: boolean;
  type?: string;
  integrity?: string;
  crossOrigin?: 'anonymous' | 'use-credentials';
}

export interface JangoLinkAttributes extends JangoHTMLAttributes {
  href?: string;
  rel?: string;
  type?: string;
  as?: string;
  integrity?: string;
  crossOrigin?: 'anonymous' | 'use-credentials';
}

export interface JangoMetaAttributes extends JangoHTMLAttributes {
  name?: string;
  content?: string;
  httpEquiv?: string;
  charSet?: string;
}

export interface JangoLabelAttributes extends JangoHTMLAttributes {
  htmlFor?: string;
}

/** SVG attributes; names are serialized case-sensitively inside `<svg>`. */
export interface JangoSVGAttributes extends JangoEventHandlers {
  class?: string;
  className?: string;
  id?: string;
  style?: JangoCSSProperties | string;
  viewBox?: string;
  width?: number | string;
  height?: number | string;
  fill?: string;
  stroke?: string;
  strokeWidth?: number | string;
  strokeLinecap?: string;
  strokeLinejoin?: string;
  strokeDasharray?: string | number;
  strokeDashoffset?: string | number;
  opacity?: number | string;
  transform?: string;
  d?: string;
  cx?: number | string;
  cy?: number | string;
  r?: number | string;
  rx?: number | string;
  ry?: number | string;
  x?: number | string;
  y?: number | string;
  x1?: number | string;
  y1?: number | string;
  x2?: number | string;
  y2?: number | string;
  points?: string;
  preserveAspectRatio?: string;
  xmlns?: string;
  gradientUnits?: string;
  gradientTransform?: string;
  offset?: number | string;
  stopColor?: string;
  stopOpacity?: number | string;
  clipPath?: string;
  mask?: string;
  filter?: string;
  fillOpacity?: number | string;
  fillRule?: string;
  textAnchor?: string;
  dominantBaseline?: string;
  key?: string | number;
  [attribute: string]: unknown;
}

/**
 * The JSX namespace consumed by the TypeScript compiler when
 * `jsxImportSource` is set to `jango.js`.
 */
export namespace JSX {
  /** Components may return elements, text, arrays, fragments or nothing. */
  type Element = RenderResult;
  interface ElementChildrenAttribute {
    children: {};
  }
  interface IntrinsicAttributes {
    key?: string | number;
  }

  interface IntrinsicElements {
    // Document structure
    a: JangoAnchorAttributes;
    abbr: JangoHTMLAttributes;
    address: JangoHTMLAttributes;
    article: JangoHTMLAttributes;
    aside: JangoHTMLAttributes;
    b: JangoHTMLAttributes;
    bdi: JangoHTMLAttributes;
    bdo: JangoHTMLAttributes;
    blockquote: JangoHTMLAttributes;
    body: JangoHTMLAttributes;
    br: JangoHTMLAttributes;
    button: JangoHTMLAttributes;
    canvas: JangoHTMLAttributes;
    caption: JangoHTMLAttributes;
    cite: JangoHTMLAttributes;
    code: JangoHTMLAttributes;
    col: JangoHTMLAttributes;
    colgroup: JangoHTMLAttributes;
    dd: JangoHTMLAttributes;
    del: JangoHTMLAttributes;
    details: JangoHTMLAttributes;
    dfn: JangoHTMLAttributes;
    div: JangoHTMLAttributes;
    dl: JangoHTMLAttributes;
    dt: JangoHTMLAttributes;
    em: JangoHTMLAttributes;
    embed: JangoHTMLAttributes;
    fieldset: JangoHTMLAttributes;
    figcaption: JangoHTMLAttributes;
    figure: JangoHTMLAttributes;
    footer: JangoHTMLAttributes;
    form: JangoFormAttributes;
    h1: JangoHTMLAttributes;
    h2: JangoHTMLAttributes;
    h3: JangoHTMLAttributes;
    h4: JangoHTMLAttributes;
    h5: JangoHTMLAttributes;
    h6: JangoHTMLAttributes;
    head: JangoHTMLAttributes;
    header: JangoHTMLAttributes;
    hgroup: JangoHTMLAttributes;
    hr: JangoHTMLAttributes;
    html: JangoHTMLAttributes;
    i: JangoHTMLAttributes;
    iframe: JangoHTMLAttributes;
    img: JangoMediaAttributes;
    input: JangoInputAttributes;
    ins: JangoHTMLAttributes;
    kbd: JangoHTMLAttributes;
    label: JangoLabelAttributes;
    legend: JangoHTMLAttributes;
    li: JangoHTMLAttributes;
    link: JangoLinkAttributes;
    main: JangoHTMLAttributes;
    map: JangoHTMLAttributes;
    mark: JangoHTMLAttributes;
    menu: JangoHTMLAttributes;
    meta: JangoMetaAttributes;
    meter: JangoHTMLAttributes;
    nav: JangoHTMLAttributes;
    noscript: JangoHTMLAttributes;
    object: JangoHTMLAttributes;
    ol: JangoListAttributes;
    optgroup: JangoHTMLAttributes;
    option: JangoOptionAttributes;
    output: JangoHTMLAttributes;
    p: JangoHTMLAttributes;
    param: JangoHTMLAttributes;
    picture: JangoHTMLAttributes;
    pre: JangoHTMLAttributes;
    progress: JangoHTMLAttributes;
    q: JangoHTMLAttributes;
    rp: JangoHTMLAttributes;
    rt: JangoHTMLAttributes;
    ruby: JangoHTMLAttributes;
    s: JangoHTMLAttributes;
    samp: JangoHTMLAttributes;
    script: JangoScriptAttributes;
    section: JangoHTMLAttributes;
    select: JangoSelectAttributes;
    slot: JangoHTMLAttributes;
    small: JangoHTMLAttributes;
    source: JangoHTMLAttributes;
    span: JangoHTMLAttributes;
    strong: JangoHTMLAttributes;
    style: JangoHTMLAttributes;
    sub: JangoHTMLAttributes;
    summary: JangoHTMLAttributes;
    sup: JangoHTMLAttributes;
    table: JangoHTMLAttributes;
    tbody: JangoHTMLAttributes;
    td: JangoTableAttributes;
    template: JangoHTMLAttributes;
    textarea: JangoTextareaAttributes;
    tfoot: JangoHTMLAttributes;
    th: JangoTableAttributes;
    thead: JangoHTMLAttributes;
    time: JangoHTMLAttributes;
    tr: JangoHTMLAttributes;
    track: JangoHTMLAttributes;
    u: JangoHTMLAttributes;
    ul: JangoHTMLAttributes;
    var: JangoHTMLAttributes;
    video: JangoMediaAttributes;
    wbr: JangoHTMLAttributes;

    // SVG
    svg: JangoSVGAttributes;
    animate: JangoSVGAttributes;
    circle: JangoSVGAttributes;
    clipPath: JangoSVGAttributes;
    defs: JangoSVGAttributes;
    ellipse: JangoSVGAttributes;
    g: JangoSVGAttributes;
    image: JangoSVGAttributes;
    line: JangoSVGAttributes;
    linearGradient: JangoSVGAttributes;
    marker: JangoSVGAttributes;
    mask: JangoSVGAttributes;
    path: JangoSVGAttributes;
    pattern: JangoSVGAttributes;
    polygon: JangoSVGAttributes;
    polyline: JangoSVGAttributes;
    radialGradient: JangoSVGAttributes;
    rect: JangoSVGAttributes;
    stop: JangoSVGAttributes;
    symbol: JangoSVGAttributes;
    text: JangoSVGAttributes;
    textPath: JangoSVGAttributes;
    tspan: JangoSVGAttributes;
    use: JangoSVGAttributes;
    view: JangoSVGAttributes;
  }
}
