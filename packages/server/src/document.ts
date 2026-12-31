/**
 * HTML document shell around server-rendered page content.
 *
 * The page tree is rendered inside `<div id="jango-app">`, the hydration root.
 * SSR state (route, loader data, action data) is embedded as JSON for the
 * client router; the JSON is escaped so it cannot break out of the script.
 */
import { type HeadCollector, serializeHead } from '@fumaly/jango-core';
import type { PageMetadata, RouteData, RouteParams } from '@fumaly/jango-router';
import { ACTION_GLOBAL, DATA_GLOBAL, ROUTE_GLOBAL } from '@fumaly/jango-shared';
import { escapeAttr, escapeText } from './serialize';

export interface DocumentState {
  path: string;
  params: RouteParams;
  query: Record<string, string>;
  status: number;
  data: RouteData;
  actionData: unknown;
  metadata: PageMetadata | null;
}

export interface DocumentOptions {
  title: string;
  description: string;
  css: string[];
  body: string;
  script: string | null;
  devScript: string | null;
  head: HeadCollector;
  state?: DocumentState;
  lang?: string;
  /** CSP nonce applied to the inline state script. */
  nonce?: string | null;
}

/**
 * JSON that is safe to inline in a `<script>` element: `<`, `>`, `&` and the
 * JS line separators are escaped so `</script>` cannot terminate the tag.
 */
export function serializeInlineJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/** The page document. */
export function renderDocument(options: DocumentOptions): string {
  const parts = renderDocumentStream(options);
  return `${parts.prefix}${options.body}${parts.suffix}`;
}

/**
 * Split the document into the markup before and after the app body. Used by
 * streaming SSR, where the body is written while it renders.
 */
export function renderDocumentStream(options: Omit<DocumentOptions, 'body'>): {
  prefix: string;
  suffix: string;
} {
  const cssLinks = options.css
    .map((href) => `<link rel="stylesheet" href="${escapeAttr(href)}" data-jango-css>`)
    .join('');
  const script = options.script
    ? `<script type="module" src="${escapeAttr(options.script)}"></script>`
    : '';
  const devScript = options.devScript
    ? `<script src="${escapeAttr(options.devScript)}"></script>`
    : '';

  const head = serializeHead(options.head);
  const title = options.head.title ?? options.title;
  void options.description;

  const nonceAttribute = options.nonce != null ? ` nonce="${escapeAttr(options.nonce)}"` : '';
  const stateScript =
    options.state !== undefined
      ? `<script${nonceAttribute}>window.${DATA_GLOBAL}=${serializeInlineJson(
          options.state,
        )};window.${ROUTE_GLOBAL}=${serializeInlineJson({
          path: options.state.path,
          params: options.state.params,
          query: options.state.query,
          status: options.state.status,
          metadata: options.state.metadata,
        })};window.${ACTION_GLOBAL}=${serializeInlineJson(options.state.actionData)};</script>`
      : '';

  const prefix = `<!DOCTYPE html>
<html lang="${escapeAttr(options.lang ?? 'en')}"${head.htmlAttributes}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeText(title)}</title>
${head.metaHtml}
${head.linkHtml}
${cssLinks}
</head>
<body${head.bodyAttributes}>
<div id="jango-app">`;
  const suffix = `</div>
${stateScript}${script}${devScript}
</body>
</html>`;
  return { prefix, suffix };
}
