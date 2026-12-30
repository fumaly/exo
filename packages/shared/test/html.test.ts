import {
  BOOLEAN_ATTRS,
  eventNameFromProp,
  isDangerousUrl,
  isEventHandlerProp,
  mapAttrName,
  serializeStyleObject,
} from '@fumaly/jango-shared';
import { describe, expect, it } from 'vitest';

describe('attribute mapping', () => {
  it('maps React-style names to HTML attributes', () => {
    expect(mapAttrName('className', false)).toBe('class');
    expect(mapAttrName('htmlFor', false)).toBe('for');
    expect(mapAttrName('tabIndex', false)).toBe('tabindex');
    expect(mapAttrName('httpEquiv', false)).toBe('http-equiv');
  });

  it('keeps native names as-is', () => {
    expect(mapAttrName('class', false)).toBe('class');
    expect(mapAttrName('for', false)).toBe('for');
    expect(mapAttrName('data-id', false)).toBe('data-id');
    expect(mapAttrName('aria-hidden', false)).toBe('aria-hidden');
  });

  it('lowercases unknown HTML attribute names', () => {
    expect(mapAttrName('Custom', false)).toBe('custom');
  });

  it('preserves case for SVG attributes', () => {
    expect(mapAttrName('viewBox', true)).toBe('viewBox');
    expect(mapAttrName('gradientTransform', true)).toBe('gradientTransform');
  });
});

describe('event handler props', () => {
  it('recognizes handler props', () => {
    expect(isEventHandlerProp('onClick')).toBe(true);
    expect(isEventHandlerProp('onDblClick')).toBe(true);
    expect(isEventHandlerProp('online')).toBe(false);
    expect(isEventHandlerProp('only')).toBe(false);
    expect(isEventHandlerProp('on')).toBe(false);
  });

  it('derives event names', () => {
    expect(eventNameFromProp('onClick')).toBe('click');
    expect(eventNameFromProp('onDblClick')).toBe('dblclick');
    expect(eventNameFromProp('onMouseEnter')).toBe('mouseenter');
  });
});

describe('serializeStyleObject', () => {
  it('converts camelCase to kebab-case', () => {
    expect(serializeStyleObject({ marginTop: 10, color: 'red' })).toBe(
      'margin-top:10px;color:red;',
    );
  });

  it('leaves unitless numbers alone', () => {
    expect(serializeStyleObject({ opacity: 0.5, zIndex: 3 })).toBe('opacity:0.5;z-index:3;');
  });

  it('skips empty values', () => {
    expect(serializeStyleObject({ color: '', margin: undefined })).toBe('');
  });
});

describe('isDangerousUrl', () => {
  it('blocks javascript: URLs in href', () => {
    expect(isDangerousUrl('href', 'javascript:alert(1)')).toBe(true);
    expect(isDangerousUrl('href', 'JaVaScRiPt:alert(1)')).toBe(true);
    expect(isDangerousUrl('href', ' javascript:alert(1)')).toBe(true);
    expect(isDangerousUrl('href', 'java\nscript:alert(1)')).toBe(true);
  });

  it('blocks vbscript: URLs', () => {
    expect(isDangerousUrl('src', 'vbscript:msgbox(1)')).toBe(true);
  });

  it('blocks non-image data: URLs', () => {
    expect(isDangerousUrl('href', 'data:text/html;base64,PHNjcmlwdD4=')).toBe(true);
  });

  it('allows image data: URLs', () => {
    expect(isDangerousUrl('src', 'data:image/png;base64,iVBORw0K')).toBe(false);
    expect(isDangerousUrl('href', 'data:font/woff2;base64,AAAA')).toBe(false);
  });

  it('allows normal URLs and non-URL attributes', () => {
    expect(isDangerousUrl('href', 'https://example.com')).toBe(false);
    expect(isDangerousUrl('href', '/about')).toBe(false);
    expect(isDangerousUrl('href', '#anchor')).toBe(false);
    expect(isDangerousUrl('title', 'javascript:alert(1)')).toBe(false);
  });
});

describe('BOOLEAN_ATTRS', () => {
  it('contains the standard boolean attributes', () => {
    expect(BOOLEAN_ATTRS.has('disabled')).toBe(true);
    expect(BOOLEAN_ATTRS.has('checked')).toBe(true);
    expect(BOOLEAN_ATTRS.has('required')).toBe(true);
    expect(BOOLEAN_ATTRS.has('href')).toBe(false);
  });
});
