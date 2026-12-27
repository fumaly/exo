/**
 * Generic hydration harness for generated (`create-exo-app`) projects.
 *
 * Loads the production SSR HTML of a generated app into happy-dom, imports the
 * real client entry chunk and exercises template-specific behaviour: reactive
 * updates, client navigation, dynamic routes, not-found handling and form
 * submissions against the running production server.
 */
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { Window } from 'happy-dom';

const base = process.env.EXO_BASE;
const htmlPath = process.env.EXO_HTML;
const statePath = process.env.EXO_DATA;
const entryPath = process.env.EXO_ENTRY;
const template = process.env.EXO_TEMPLATE ?? 'minimal';
const csrf = process.env.EXO_CSRF ?? '';
const startPath = process.env.EXO_START_PATH ?? '/';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function run() {
  const html = await readFile(htmlPath, 'utf8');
  const state = JSON.parse(await readFile(statePath, 'utf8'));

  const window = new Window({
    url: `${base}${startPath}`,
    settings: { disableJavaScriptEvaluation: true },
  });
  window.document.write(html);

  const globals = globalThis;
  globals.window = window;
  globals.document = window.document;
  globals.location = window.location;
  globals.history = window.history;
  Object.defineProperty(globals, 'navigator', { value: window.navigator, configurable: true });
  globals.Node = window.Node;
  globals.Element = window.Element;
  globals.HTMLElement = window.HTMLElement;
  globals.Event = window.Event;
  globals.SubmitEvent = window.SubmitEvent;
  globals.MouseEvent = window.MouseEvent;
  globals.CustomEvent = window.CustomEvent;
  globals.FormData = window.FormData;
  globals.requestAnimationFrame = (callback) => setTimeout(() => callback(Date.now()), 0);
  globals.cancelAnimationFrame = (id) => clearTimeout(id);
  globals.__EXO_DATA__ = state;

  const nodeFetch = globalThis.fetch;
  globals.fetch = (input, init = {}) => {
    const target = typeof input === 'string' ? new URL(input, base) : input;
    const method = (init.method ?? 'GET').toUpperCase();
    const headers = new Headers(init.headers ?? {});
    if (method !== 'GET' && method !== 'HEAD') {
      headers.set('origin', base);
      if (csrf !== '') {
        headers.set('cookie', `exo_csrf=${csrf}`);
        headers.set('x-exo-csrf', csrf);
      }
    }
    let body = init.body;
    if (body instanceof window.FormData) {
      const converted = new globalThis.FormData();
      for (const [key, value] of body) converted.append(key, value);
      body = converted;
    }
    return nodeFetch(target, { ...init, body, headers });
  };
  if (csrf !== '') {
    window.document.cookie = `exo_csrf=${csrf}`;
  }

  const { router } = await import(pathToFileURL(entryPath).href);
  await wait(60);

  const result = {
    template,
    hydrated: window.document.querySelector('#exo-app') !== null,
    title: window.document.title,
    steps: {},
    errors: [],
  };
  const step = (name, value) => {
    result.steps[name] = value;
  };

  const text = (selector) => window.document.querySelector(selector)?.textContent?.trim() ?? null;
  const count = (selector) => window.document.querySelectorAll(selector).length;

  if (template === 'minimal') {
    step('counterBefore', text('.counter-value'));
    window.document.querySelector('button[aria-label="Increment"]')?.click();
    await wait(30);
    window.document.querySelector('button[aria-label="Increment"]')?.click();
    await wait(30);
    step('counterAfter', text('.counter-value'));

    const header = window.document.querySelector('.site-header');
    await router.navigate('/about');
    await wait(120);
    step('aboutPath', window.location.pathname);
    step('aboutHeading', text('.prose h1'));
    step('headerPreserved', window.document.querySelector('.site-header') === header);
    step('titleAfterNavigation', window.document.title);
  }

  if (template === 'dashboard') {
    const topbar = window.document.querySelector('.topbar');
    await router.navigate('/dashboard');
    await wait(200);
    step('dashboardPath', window.location.pathname);
    step('statCards', count('.stat'));
    step('tableRows', count('tbody tr'));
    step('shellPreserved', window.document.querySelector('.topbar') === topbar);
    step('heading', text('.panel-header h1'));

    await router.navigate('/dashboard/activity');
    await wait(200);
    step('activityPath', window.location.pathname);
    step('timelineItems', count('.timeline-item'));
    step('activeLink', text('.side-link.active'));
  }

  if (template === 'blog') {
    step('initialCards', count('.post-card'));
    await router.navigate('/blog/rendering-model');
    await wait(200);
    step('articlePath', window.location.pathname);
    step('articleTitle', text('.article-header h1'));
    step('articleParagraphs', count('.article-body p'));
    step('articleDocumentTitle', window.document.title);

    await router.navigate('/blog/does-not-exist');
    await wait(200);
    step('notFoundPath', window.location.pathname);
    step('notFoundHeading', text('.not-found h1'));

    await router.navigate('/');
    await wait(200);
    step('backHomeCards', count('.post-card'));
  }

  if (template === 'forms') {
    const form = window.document.querySelector('form');
    step('formPresent', form !== null);
    form?.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await wait(500);
    step('nameError', text('#name-error'));
    step('emailError', text('#email-error'));
    step('successBefore', count('.banner.success'));

    const set = (selector, value) => {
      const input = window.document.querySelector(selector);
      if (input) {
        input.value = value;
      }
    };
    set('#name', 'Ada Lovelace');
    set('#email', 'ada@example.com');
    set('#topic', 'Bug report');
    set('#message', 'The hydration harness submits this message to the route action.');
    const retry = window.document.querySelector('form');
    retry?.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await wait(600);
    step('successAfter', count('.banner.success'));
    step('successText', text('.banner.success'));
  }

  console.log(`__EXO_TEMPLATE__${JSON.stringify(result)}`);
}

run().catch((error) => {
  console.log(
    `__EXO_TEMPLATE__${JSON.stringify({ error: error instanceof Error ? error.stack : String(error), steps: {} })}`,
  );
  process.exitCode = 1;
});
