/** JSX type declarations for the @fumaly/exo automatic JSX runtime. */
import type { RenderResult } from '@fumaly/exo-shared';

type EventHandler<E extends Event = Event> = (event: E) => void;

/** Common event handler props (names follow the `onClick` convention). */
export interface ExoEventHandlers {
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
export interface ExoCSSProperties {
  [property: string]: string | number | undefined;
}

/** Attributes accepted by every HTML element. */
export interface ExoHTMLAttributes extends ExoEventHandlers {
  class?: string;
  className?: string;
  id?: string;
  title?: string;
  style?: ExoCSSProperties | string;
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

export interface ExoAnchorAttributes extends ExoHTMLAttributes {
  href?: string;
  target?: string;
  rel?: string;
  download?: string | boolean;
  hreflang?: string;
}

export interface ExoMediaAttributes extends ExoHTMLAttributes {
  src?: string;
  alt?: string;
  width?: number | string;
  height?: number | string;
  loading?: 'eager' | 'lazy';
  crossOrigin?: 'anonymous' | 'use-credentials';
  srcset?: string;
  sizes?: string;
}

export interface ExoInputAttributes extends ExoHTMLAttributes {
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

export interface ExoFormAttributes extends ExoHTMLAttributes {
  action?: string;
  method?: string;
  name?: string;
  noValidate?: boolean;
  target?: string;
  encType?: string;
}

export interface ExoTextareaAttributes extends ExoHTMLAttributes {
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

export interface ExoSelectAttributes extends ExoHTMLAttributes {
  value?: string;
  multiple?: boolean;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  size?: number;
}

export interface ExoOptionAttributes extends ExoHTMLAttributes {
  value?: string;
  selected?: boolean;
  disabled?: boolean;
  label?: string;
}

export interface ExoListAttributes extends ExoHTMLAttributes {
  start?: number;
  reversed?: boolean;
}

export interface ExoTableAttributes extends ExoHTMLAttributes {
  colSpan?: number;
  rowSpan?: number;
  headers?: string;
  scope?: string;
}

export interface ExoScriptAttributes extends ExoHTMLAttributes {
  src?: string;
  async?: boolean;
  defer?: boolean;
  type?: string;
  integrity?: string;
  crossOrigin?: 'anonymous' | 'use-credentials';
}

export interface ExoLinkAttributes extends ExoHTMLAttributes {
  href?: string;
  rel?: string;
  type?: string;
  as?: string;
  integrity?: string;
  crossOrigin?: 'anonymous' | 'use-credentials';
}

export interface ExoMetaAttributes extends ExoHTMLAttributes {
  name?: string;
  content?: string;
  httpEquiv?: string;
  charSet?: string;
}

export interface ExoLabelAttributes extends ExoHTMLAttributes {
  htmlFor?: string;
}

/** SVG attributes; names are serialized case-sensitively inside `<svg>`. */
export interface ExoSVGAttributes extends ExoEventHandlers {
  class?: string;
  className?: string;
  id?: string;
  style?: ExoCSSProperties | string;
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
 * `jsxImportSource` is set to `@fumaly/exo`.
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
    a: ExoAnchorAttributes;
    abbr: ExoHTMLAttributes;
    address: ExoHTMLAttributes;
    article: ExoHTMLAttributes;
    aside: ExoHTMLAttributes;
    b: ExoHTMLAttributes;
    bdi: ExoHTMLAttributes;
    bdo: ExoHTMLAttributes;
    blockquote: ExoHTMLAttributes;
    body: ExoHTMLAttributes;
    br: ExoHTMLAttributes;
    button: ExoHTMLAttributes;
    canvas: ExoHTMLAttributes;
    caption: ExoHTMLAttributes;
    cite: ExoHTMLAttributes;
    code: ExoHTMLAttributes;
    col: ExoHTMLAttributes;
    colgroup: ExoHTMLAttributes;
    dd: ExoHTMLAttributes;
    del: ExoHTMLAttributes;
    details: ExoHTMLAttributes;
    dfn: ExoHTMLAttributes;
    div: ExoHTMLAttributes;
    dl: ExoHTMLAttributes;
    dt: ExoHTMLAttributes;
    em: ExoHTMLAttributes;
    embed: ExoHTMLAttributes;
    fieldset: ExoHTMLAttributes;
    figcaption: ExoHTMLAttributes;
    figure: ExoHTMLAttributes;
    footer: ExoHTMLAttributes;
    form: ExoFormAttributes;
    h1: ExoHTMLAttributes;
    h2: ExoHTMLAttributes;
    h3: ExoHTMLAttributes;
    h4: ExoHTMLAttributes;
    h5: ExoHTMLAttributes;
    h6: ExoHTMLAttributes;
    head: ExoHTMLAttributes;
    header: ExoHTMLAttributes;
    hgroup: ExoHTMLAttributes;
    hr: ExoHTMLAttributes;
    html: ExoHTMLAttributes;
    i: ExoHTMLAttributes;
    iframe: ExoHTMLAttributes;
    img: ExoMediaAttributes;
    input: ExoInputAttributes;
    ins: ExoHTMLAttributes;
    kbd: ExoHTMLAttributes;
    label: ExoLabelAttributes;
    legend: ExoHTMLAttributes;
    li: ExoHTMLAttributes;
    link: ExoLinkAttributes;
    main: ExoHTMLAttributes;
    map: ExoHTMLAttributes;
    mark: ExoHTMLAttributes;
    menu: ExoHTMLAttributes;
    meta: ExoMetaAttributes;
    meter: ExoHTMLAttributes;
    nav: ExoHTMLAttributes;
    noscript: ExoHTMLAttributes;
    object: ExoHTMLAttributes;
    ol: ExoListAttributes;
    optgroup: ExoHTMLAttributes;
    option: ExoOptionAttributes;
    output: ExoHTMLAttributes;
    p: ExoHTMLAttributes;
    param: ExoHTMLAttributes;
    picture: ExoHTMLAttributes;
    pre: ExoHTMLAttributes;
    progress: ExoHTMLAttributes;
    q: ExoHTMLAttributes;
    rp: ExoHTMLAttributes;
    rt: ExoHTMLAttributes;
    ruby: ExoHTMLAttributes;
    s: ExoHTMLAttributes;
    samp: ExoHTMLAttributes;
    script: ExoScriptAttributes;
    section: ExoHTMLAttributes;
    select: ExoSelectAttributes;
    slot: ExoHTMLAttributes;
    small: ExoHTMLAttributes;
    source: ExoHTMLAttributes;
    span: ExoHTMLAttributes;
    strong: ExoHTMLAttributes;
    style: ExoHTMLAttributes;
    sub: ExoHTMLAttributes;
    summary: ExoHTMLAttributes;
    sup: ExoHTMLAttributes;
    table: ExoHTMLAttributes;
    tbody: ExoHTMLAttributes;
    td: ExoTableAttributes;
    template: ExoHTMLAttributes;
    textarea: ExoTextareaAttributes;
    tfoot: ExoHTMLAttributes;
    th: ExoTableAttributes;
    thead: ExoHTMLAttributes;
    time: ExoHTMLAttributes;
    tr: ExoHTMLAttributes;
    track: ExoHTMLAttributes;
    u: ExoHTMLAttributes;
    ul: ExoHTMLAttributes;
    var: ExoHTMLAttributes;
    video: ExoMediaAttributes;
    wbr: ExoHTMLAttributes;

    // SVG
    svg: ExoSVGAttributes;
    animate: ExoSVGAttributes;
    circle: ExoSVGAttributes;
    clipPath: ExoSVGAttributes;
    defs: ExoSVGAttributes;
    ellipse: ExoSVGAttributes;
    g: ExoSVGAttributes;
    image: ExoSVGAttributes;
    line: ExoSVGAttributes;
    linearGradient: ExoSVGAttributes;
    marker: ExoSVGAttributes;
    mask: ExoSVGAttributes;
    path: ExoSVGAttributes;
    pattern: ExoSVGAttributes;
    polygon: ExoSVGAttributes;
    polyline: ExoSVGAttributes;
    radialGradient: ExoSVGAttributes;
    rect: ExoSVGAttributes;
    stop: ExoSVGAttributes;
    symbol: ExoSVGAttributes;
    text: ExoSVGAttributes;
    textPath: ExoSVGAttributes;
    tspan: ExoSVGAttributes;
    use: ExoSVGAttributes;
    view: ExoSVGAttributes;
  }
}
