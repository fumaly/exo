/** Error types and production-safe error pages. */

export class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

export class RequestBodyTooLargeError extends Error {
  constructor(readonly maxBytes: number) {
    super(`Request body exceeds the ${maxBytes} byte limit.`);
    this.name = 'RequestBodyTooLargeError';
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Minimal styled page for framework-generated errors (404/500). */
export function errorPageHtml(
  status: number,
  title: string,
  message: string,
  stack?: string,
): string {
  const stackHtml =
    stack !== undefined ? `<pre class="jango-stack">${escapeHtml(stack)}</pre>` : '';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${status} ${escapeHtml(title)}</title>
<style>
:root{color-scheme:light dark}
body{margin:0;font:16px/1.6 system-ui,-apple-system,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;background:#0b0d10;color:#e7ebf0}
main{max-width:640px;padding:48px 32px}
h1{font-size:56px;margin:0 0 8px;letter-spacing:-.02em;color:#f5b544}
h2{font-size:18px;margin:0 0 16px;font-weight:600}
p{margin:0 0 12px;color:#9aa5b1}
pre{background:#14181d;border:1px solid #262c34;border-radius:8px;padding:16px;overflow:auto;font-size:13px;color:#f8c8c8}
</style>
</head>
<body><main role="main">
<h1>${status}</h1>
<h2>${escapeHtml(title)}</h2>
<p>${escapeHtml(message)}</p>
${stackHtml}
</main></body>
</html>`;
}

/** JSON body for API errors. Never includes stack traces in production. */
export function apiErrorJson(message: string): string {
  return JSON.stringify({ error: message });
}
