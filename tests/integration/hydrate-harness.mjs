/**
 * Standalone hydration harness.
 *
 * The integration test starts the production server and writes the SSR HTML
 * and state to disk, then runs this script in a separate Node process. A
 * separate process is required because vitest's module runner cannot import
 * the built client chunks natively.
 *
 * It hydrates the real production bundle into happy-dom and reports what
 * happened as JSON on stdout.
 */
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { Window } from 'happy-dom';

const base = process.env.JANGO_BASE;
const htmlPath = process.env.JANGO_HTML;
const statePath = process.env.JANGO_STATE;
const entryPath = process.env.JANGO_ENTRY;
const csrf = process.env.JANGO_CSRF ?? '';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const NodeFormData = globalThis.FormData;

async function main() {
  const html = await readFile(htmlPath, 'utf8');
  const state = JSON.parse(await readFile(statePath, 'utf8'));

  const window = new Window({
    url: `${base}/`,
    settings: { disableJavaScriptEvaluation: true },
  });
  window.document.write(html);

  const globals = globalThis;
  globals.window = window;
  globals.document = window.document;
  globals.location = window.location;
  globals.history = window.history;
  Object.defineProperty(globals, 'navigator', {
    value: window.navigator,
    configurable: true,
  });
  globals.Node = window.Node;
  globals.Element = window.Element;
  globals.HTMLElement = window.HTMLElement;
  globals.FormData = window.FormData;
  globals.Event = window.Event;
  globals.MouseEvent = window.MouseEvent;
  globals.CustomEvent = window.CustomEvent;
  globals.requestAnimationFrame = (callback) => setTimeout(() => callback(Date.now()), 0);
  globals.cancelAnimationFrame = (id) => clearTimeout(id);
  globals.__JANGO_DATA__ = state;

  const nodeFetch = globalThis.fetch;
  globals.fetch = (input, init = {}) => {
    const target = typeof input === 'string' ? new URL(input, base) : input;
    const method = (init.method ?? 'GET').toUpperCase();
    const headers = new Headers(init.headers ?? {});
    if (method !== 'GET' && method !== 'HEAD') {
      headers.set('origin', base);
      if (csrf !== '') {
        headers.set('cookie', `jango_csrf=${csrf}`);
        headers.set('x-jango-csrf', csrf);
      }
    }
    // happy-dom FormData cannot be sent by Node fetch; rebind entries to the
    // platform FormData while keeping browser-style DOM form serialization.
    let body = init.body;
    if (body instanceof window.FormData) {
      const converted = new NodeFormData();
      for (const [key, value] of body) converted.append(key, value);
      body = converted;
    }
    return nodeFetch(target, { ...init, body, headers });
  };
  window.document.cookie = `jango_csrf=${csrf}`;

  const { router } = await import(pathToFileURL(entryPath).href);
  await wait(50);

  const result = {
    title: window.document.querySelector('#title')?.textContent ?? null,
    greeting: window.document.querySelector('#greeting')?.textContent ?? null,
    appMarkup: window.document.querySelector('#jango-app')?.innerHTML ?? '',
    hydrated: window.document.querySelector('#title') !== null,
    countBefore: window.document.querySelector('#count')?.textContent ?? null,
    countAfter: null,
    doubledAfter: null,
    navigation: {},
    form: {},
    actionForm: {},
    dashboard: {},
    errorBoundary: null,
    error: null,
  };

  try {
    const local = window.document.querySelector('#local');
    local?.click();
    await wait(30);
    result.countAfter = window.document.querySelector('#count')?.textContent ?? null;
    result.doubledAfter = window.document.querySelector('#doubled')?.textContent ?? null;

    window.document.querySelector('#server')?.click();
    await wait(400);
    result.directAction = window.document.querySelector('#server-value')?.textContent ?? null;

    const actionForm = window.document.querySelector('#action-form');
    const actionNote = window.document.querySelector('#action-note');
    if (actionNote) actionNote.value = 'hello action';
    actionForm?.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await wait(800);
    result.actionForm = {
      saved: window.document.querySelector('#action-result')?.textContent ?? null,
      error: window.document.querySelector('#action-form-error')?.textContent ?? null,
      button: window.document.querySelector('#action-form button')?.textContent ?? null,
    };

    const header = window.document.querySelector('header');
    await router.navigate('/about');
    await wait(80);
    result.navigation = {
      path: window.location.pathname,
      heading: window.document.querySelector('#about')?.textContent ?? null,
      headerPreserved: window.document.querySelector('header') === header,
      headerHtml: header?.outerHTML ?? null,
      currentHeaderHtml: window.document.querySelector('header')?.outerHTML ?? null,
    };

    const formData = new FormData();
    formData.set('message', 'from the client');
    await router.submit(formData, { action: '/' });
    await wait(80);
    result.form = {
      message: window.document.querySelector('#form-message')?.textContent ?? null,
      error: window.document.querySelector('#form-error')?.textContent ?? null,
    };

    await router.navigate('/dashboard');
    await wait(100);
    result.dashboard = {
      heading: window.document.querySelector('#dashboard')?.textContent ?? null,
      sidebar: window.document.querySelector('#sidebar')?.textContent ?? null,
      widgets: window.document.querySelector('#widgets')?.textContent ?? null,
    };

    await router.navigate('/dashboard?fail=1');
    await wait(120);
    result.errorBoundary = window.document.querySelector('#dashboard-error')?.textContent ?? null;
  } catch (error) {
    result.error = error instanceof Error ? `${error.message}\n${error.stack}` : String(error);
  }

  window.close();
  process.stdout.write(`\n__JANGO_HYDRATION__${JSON.stringify(result)}\n`);
}

main().catch((error) => {
  process.stdout.write(
    `\n__JANGO_HYDRATION__${JSON.stringify({
      error: error instanceof Error ? `${error.message}\n${error.stack}` : String(error),
    })}\n`,
  );
  process.exitCode = 1;
});
