/**
 * HTML/SVG serialization knowledge shared by the server renderer and the
 * client DOM renderer so both agree on attribute mapping and element rules.
 */

/** Elements that must not receive a closing tag. */
export const VOID_ELEMENTS: ReadonlySet<string> = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

/**
 * React-style camelCase attribute names mapped to the real HTML attribute.
 * Native HTML names (`class`, `for`, ...) are always accepted as-is.
 */
export const HTML_ATTR_MAP: Readonly<Record<string, string>> = {
  className: 'class',
  htmlFor: 'for',
  tabIndex: 'tabindex',
  readOnly: 'readonly',
  maxLength: 'maxlength',
  minLength: 'minlength',
  colSpan: 'colspan',
  rowSpan: 'rowspan',
  contentEditable: 'contenteditable',
  spellCheck: 'spellcheck',
  srcDoc: 'srcdoc',
  autoComplete: 'autocomplete',
  autoFocus: 'autofocus',
  autoPlay: 'autoplay',
  crossOrigin: 'crossorigin',
  dateTime: 'datetime',
  encType: 'enctype',
  formAction: 'formaction',
  noValidate: 'novalidate',
  playsInline: 'playsinline',
  referrerPolicy: 'referrerpolicy',
  acceptCharset: 'accept-charset',
  accessKey: 'accesskey',
  allowFullScreen: 'allowfullscreen',
  autoCapitalize: 'autocapitalize',
  enterKeyHint: 'enterkeyhint',
  inputMode: 'inputmode',
  isMap: 'ismap',
  loading: 'loading',
  fetchPriority: 'fetchpriority',
  httpEquiv: 'http-equiv',
  itemProp: 'itemprop',
  useMap: 'usemap',
};

/**
 * camelCase SVG presentation/geometry attributes mapped to their real SVG
 * names. SVG attributes are case sensitive, so `strokeWidth` must serialize as
 * `stroke-width`; `viewBox` and friends are already correct and pass through.
 */
export const SVG_ATTR_MAP: Readonly<Record<string, string>> = {
  className: 'class',
  htmlFor: 'for',
  tabIndex: 'tabindex',
  strokeWidth: 'stroke-width',
  strokeLinecap: 'stroke-linecap',
  strokeLinejoin: 'stroke-linejoin',
  strokeMiterlimit: 'stroke-miterlimit',
  strokeDasharray: 'stroke-dasharray',
  strokeDashoffset: 'stroke-dashoffset',
  strokeOpacity: 'stroke-opacity',
  fillOpacity: 'fill-opacity',
  fillRule: 'fill-rule',
  clipRule: 'clip-rule',
  clipPath: 'clip-path',
  stopColor: 'stop-color',
  stopOpacity: 'stop-opacity',
  floodColor: 'flood-color',
  floodOpacity: 'flood-opacity',
  lightingColor: 'lighting-color',
  colorInterpolation: 'color-interpolation',
  colorInterpolationFilters: 'color-interpolation-filters',
  fontFamily: 'font-family',
  fontSize: 'font-size',
  fontSizeAdjust: 'font-size-adjust',
  fontWeight: 'font-weight',
  fontStyle: 'font-style',
  fontVariant: 'font-variant',
  letterSpacing: 'letter-spacing',
  wordSpacing: 'word-spacing',
  textAnchor: 'text-anchor',
  textDecoration: 'text-decoration',
  textLength: 'textLength',
  lengthAdjust: 'lengthAdjust',
  dominantBaseline: 'dominant-baseline',
  alignmentBaseline: 'alignment-baseline',
  baselineShift: 'baseline-shift',
  markerStart: 'marker-start',
  markerMid: 'marker-mid',
  markerEnd: 'marker-end',
  paintOrder: 'paint-order',
  shapeRendering: 'shape-rendering',
  vectorEffect: 'vector-effect',
  gradientUnits: 'gradientUnits',
  gradientTransform: 'gradientTransform',
  spreadMethod: 'spreadMethod',
  patternUnits: 'patternUnits',
  patternContentUnits: 'patternContentUnits',
  patternTransform: 'patternTransform',
  markerUnits: 'markerUnits',
  markerWidth: 'markerWidth',
  markerHeight: 'markerHeight',
  refX: 'refX',
  refY: 'refY',
  maskUnits: 'maskUnits',
  maskContentUnits: 'maskContentUnits',
  filterUnits: 'filterUnits',
  primitiveUnits: 'primitiveUnits',
  startOffset: 'startOffset',
  preserveAspectRatio: 'preserveAspectRatio',
  pathLength: 'pathLength',
  requiredFeatures: 'requiredFeatures',
  systemLanguage: 'systemLanguage',
  stdDeviation: 'stdDeviation',
  baseFrequency: 'baseFrequency',
  numOctaves: 'numOctaves',
  specularConstant: 'specularConstant',
  specularExponent: 'specularExponent',
  surfaceScale: 'surfaceScale',
  diffuseConstant: 'diffuseConstant',
  kernelMatrix: 'kernelMatrix',
  kernelUnitLength: 'kernelUnitLength',
  tableValues: 'tableValues',
  targetX: 'targetX',
  targetY: 'targetY',
  xChannelSelector: 'xChannelSelector',
  yChannelSelector: 'yChannelSelector',
  stitchTiles: 'stitchTiles',
  zoomAndPan: 'zoomAndPan',
  xlinkHref: 'xlink:href',
  xlinkTitle: 'xlink:title',
  xmlLang: 'xml:lang',
  xmlSpace: 'xml:space',
};

/** SVG element tags. Entering an `<svg>` switches the subtree to SVG rules. */
export const SVG_TAGS: ReadonlySet<string> = new Set([
  'svg',
  'animate',
  'animateMotion',
  'animateTransform',
  'circle',
  'clipPath',
  'defs',
  'desc',
  'ellipse',
  'feBlend',
  'feColorMatrix',
  'feComponentTransfer',
  'feComposite',
  'feConvolveMatrix',
  'feDiffuseLighting',
  'feDisplacementMap',
  'feDistantLight',
  'feDropShadow',
  'feFlood',
  'feFuncA',
  'feFuncB',
  'feFuncG',
  'feFuncR',
  'feGaussianBlur',
  'feImage',
  'feMerge',
  'feMergeNode',
  'feMorphology',
  'feOffset',
  'fePointLight',
  'feSpecularLighting',
  'feSpotLight',
  'feTile',
  'feTurbulence',
  'filter',
  'foreignObject',
  'g',
  'image',
  'line',
  'linearGradient',
  'marker',
  'mask',
  'metadata',
  'mpath',
  'path',
  'pattern',
  'polygon',
  'polyline',
  'radialGradient',
  'rect',
  'set',
  'stop',
  'switch',
  'symbol',
  'text',
  'textPath',
  'tspan',
  'use',
  'view',
]);

/**
 * Numeric style values that must not receive a `px` suffix.
 * Every other number gets `px` appended, matching common expectations.
 */
export const UNITLESS_STYLE_PROPS: ReadonlySet<string> = new Set([
  'animation-iteration-count',
  'aspect-ratio',
  'column-count',
  'flex',
  'flex-grow',
  'flex-shrink',
  'font-weight',
  'line-height',
  'opacity',
  'order',
  'orphans',
  'scale',
  'tab-size',
  'widows',
  'z-index',
  'zoom',
]);

/**
 * Boolean HTML attributes: `true` serializes as the bare attribute
 * (`disabled`), `false` omits it entirely. Other attributes receiving
 * `true` are serialized as the string "true".
 */
export const BOOLEAN_ATTRS: ReadonlySet<string> = new Set([
  'allowfullscreen',
  'async',
  'autofocus',
  'autoplay',
  'checked',
  'controls',
  'default',
  'defer',
  'disabled',
  'formnovalidate',
  'hidden',
  'inert',
  'ismap',
  'itemscope',
  'loop',
  'multiple',
  'muted',
  'nomodule',
  'novalidate',
  'open',
  'playsinline',
  'readonly',
  'required',
  'reversed',
  'selected',
]);

/** Props that start with `on` followed by an uppercase letter are handlers. */
export function isEventHandlerProp(name: string): boolean {
  return name.length > 2 && name.startsWith('on') && name[2] === name[2]?.toUpperCase();
}

/** Event name for a handler prop: `onDblClick` -> `dblclick`. */
export function eventNameFromProp(name: string): string {
  return name.slice(2).toLowerCase();
}

/** Map a prop name to the serialized HTML/SVG attribute name. */
export function mapAttrName(name: string, isSvg: boolean): string {
  if (name.startsWith('data-') || name.startsWith('aria-')) {
    return name;
  }
  if (isSvg) {
    const mapped = SVG_ATTR_MAP[name];
    if (mapped) {
      return mapped;
    }
    return name;
  }
  const mapped = HTML_ATTR_MAP[name];
  if (mapped) {
    return mapped;
  }
  return name.toLowerCase();
}

function camelToKebab(key: string): string {
  return key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

/**
 * Serialize a style object to a CSS string.
 * Numbers get a `px` suffix unless the property is unitless.
 */
export function serializeStyleObject(
  style: Readonly<Record<string, string | number | undefined>>,
): string {
  let out = '';
  for (const [key, value] of Object.entries(style)) {
    if (value === undefined || value === null || value === '') {
      continue;
    }
    const prop = camelToKebab(key);
    const suffix = typeof value === 'number' && !UNITLESS_STYLE_PROPS.has(prop) ? 'px' : '';
    out += `${prop}:${value}${suffix};`;
  }
  return out;
}

const DANGEROUS_URL_SCHEMES = ['javascript:', 'vbscript:', 'jscript:', 'livescript:'];

/** Attributes whose values are URLs and need scheme validation. */
const URL_ATTRS: ReadonlySet<string> = new Set([
  'href',
  'src',
  'action',
  'formaction',
  'xlink:href',
]);

/**
 * Returns true when the attribute value is a URL the framework refuses to
 * emit. `javascript:`-style URLs are always refused; `data:` URLs are only
 * allowed for images and fonts.
 */
export function isDangerousUrl(attr: string, value: string): boolean {
  if (!URL_ATTRS.has(attr)) {
    return false;
  }
  if (typeof value !== 'string') {
    return false;
  }
  // Strip control characters and whitespace before checking the scheme.
  const normalized = value
    // biome-ignore lint/suspicious/noControlCharactersInRegex: intentional — control characters must be stripped to catch obfuscated javascript: URLs.
    .replace(/[\x00-\x1f\x7f\s]/g, '')
    .trim()
    .toLowerCase();
  for (const scheme of DANGEROUS_URL_SCHEMES) {
    if (normalized.startsWith(scheme)) {
      return true;
    }
  }
  if (normalized.startsWith('data:')) {
    return !/data:(image|font)\//.test(normalized);
  }
  return false;
}
