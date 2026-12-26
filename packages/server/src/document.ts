/** HTML document shell around server-rendered page content. */
import { escapeAttr, escapeText } from './serialize';

export interface DocumentOptions {
  title: string;
  description: string;
  css: string[];
  body: string;
  script: string | null;
  devScript: string | null;
}

/**
 * The page document. The app tree is server-rendered inside
 * `<div id="exo-app">`, which is the hydration root used by the client.
 */
export function renderDocument(options: DocumentOptions): string {
  const cssLinks = options.css
    .map((href) => `<link rel="stylesheet" href="${escapeAttr(href)}">`)
    .join('');
  const script = options.script
    ? `<script type="module" src="${escapeAttr(options.script)}"></script>`
    : '';
  const devScript = options.devScript
    ? `<script src="${escapeAttr(options.devScript)}"></script>`
    : '';
  const description = options.description
    ? `<meta name="description" content="${escapeAttr(options.description)}">`
    : '';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeText(options.title)}</title>
${description}
${cssLinks}
</head>
<body>
<div id="exo-app">${options.body}</div>
${script}${devScript}
</body>
</html>`;
}
