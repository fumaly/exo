/**
 * Code generation for client per-route entries and the server entry used by
 * `jango dev`, `jango build` and `jango start`.
 *
 * Client entries:
 * - the app shell and every layout are imported statically (they are shared)
 * - the initial page module is imported statically so hydration has no flash
 * - every other page is a dynamic import, so esbuild emits one chunk per route
 * - SSR state is read from `window.__JANGO_DATA__` and handed to the router
 *
 * Server entries:
 * - every page, layout and boundary module is imported statically
 * - the server action registry maps generated ids to module exports
 */

import type { PageRouteInfo, RouteInfo } from '@fumaly/jango-router';
import type { JangoMode } from '@fumaly/jango-shared';
import type { ActionModuleInfo } from './actions';

export interface PageAssets {
  js: string | null;
  css: string[];
}

/** Stable entry name for a route: `/blog/:slug` -> `blog-slug`, `/` -> `index`. */
export function routeEntryName(route: Pick<RouteInfo, 'kind' | 'segments'>): string {
  const name = route.segments
    .map((segment) => segment.replace(/^[*:?]+/, '').replace(/\?$/, ''))
    .filter((segment) => segment !== '')
    .join('-');
  return name === '' ? 'index' : name;
}

export interface EntryOptions {
  appFile: string | null;
  /** Page routes only (not the not-found route). */
  routes: PageRouteInfo[];
  /** API routes (server only). */
  apiRoutes?: import('@fumaly/jango-router').ApiRouteInfo[];
  notFoundRoute: PageRouteInfo | null;
  /** Root `not-found.tsx` component rendered for unmatched URLs. */
  notFoundComponentFile?: string | null;
  actions: ActionModuleInfo[];
  middlewareFile: string | null;
  mode: JangoMode;
  appName: string;
  appDescription: string;
  pageAssets: Record<string, PageAssets>;
  staleTime?: number;
  csp?: boolean;
  allowNoOrigin?: boolean;
  maxBodyBytes?: number;
  streaming?: boolean;
  trustProxy?: boolean;
}

function q(value: string): string {
  return JSON.stringify(value.split('\\').join('/'));
}

function uniqueFiles(files: Iterable<string>): string[] {
  return [...new Set([...files].filter((file) => file !== null))];
}

/** Assign a stable import binding per file. */
function createBindings(files: string[], prefix: string): Map<string, string> {
  const bindings = new Map<string, string>();
  files.forEach((file, index) => {
    bindings.set(file, `${prefix}${index}`);
  });
  return bindings;
}

function routeModules(route: PageRouteInfo): string[] {
  const files = [route.file, ...route.layouts];
  if (route.errorFile !== null) {
    files.push(route.errorFile);
  }
  if (route.loadingFile !== null) {
    files.push(route.loadingFile);
  }
  if (route.notFoundFile !== null) {
    files.push(route.notFoundFile);
  }
  return files;
}

// ---------------------------------------------------------------------------
// Client entry
// ---------------------------------------------------------------------------

export function generateClientEntry(initial: PageRouteInfo, options: EntryOptions): string {
  const layoutFiles = uniqueFiles(options.routes.flatMap((route) => route.layouts)).sort();
  const layoutBindings = createBindings(layoutFiles, 'Layout');

  const imports: string[] = [];
  imports.push(`import { createElement, decodePayload } from 'jango-web';`);
  imports.push(`import { createRouter, RouterRoot } from 'jango-web/router';`);
  imports.push(`import { hydrate } from 'jango-web/client';`);
  if (options.appFile !== null) {
    imports.push(`import App from ${q(options.appFile)};`);
  }
  for (const file of layoutFiles) {
    imports.push(`import ${layoutBindings.get(file)} from ${q(file)};`);
  }
  imports.push(`import * as initialPageModule from ${q(initial.file)};`);
  if (initial.errorFile !== null) {
    imports.push(`import * as initialErrorModule from ${q(initial.errorFile)};`);
  }
  if (initial.loadingFile !== null) {
    imports.push(`import * as initialLoadingModule from ${q(initial.loadingFile)};`);
  }
  if (options.notFoundRoute !== null) {
    imports.push(`import * as notFoundModule from ${q(options.notFoundRoute.file)};`);
  }
  const boundaryNotFound =
    options.notFoundRoute === null && options.notFoundComponentFile != null
      ? options.notFoundComponentFile
      : null;
  if (boundaryNotFound !== null) {
    imports.push(`import * as boundaryNotFoundModule from ${q(boundaryNotFound)};`);
  }

  const routeLiterals: string[] = [];
  for (const route of options.routes) {
    const isInitial = route.path === initial.path;
    const layouts = route.layouts.map((file) => layoutBindings.get(file) ?? 'null').join(', ');
    const lines: string[] = [
      `  {`,
      `    kind: 'page',`,
      `    path: ${JSON.stringify(route.path)},`,
      `    segments: ${JSON.stringify(route.segments)},`,
      `    layouts: [${layouts}],`,
      isInitial
        ? `    loadPage: () => Promise.resolve(initialPageModule),`
        : `    loadPage: () => import(${q(route.file)}),`,
    ];
    if (route.errorFile !== null) {
      lines.push(`    loadError: () => import(${q(route.errorFile)}),`);
      if (isInitial) {
        lines.push(`    initialErrorModule,`);
      }
    }
    if (route.loadingFile !== null) {
      lines.push(`    loadLoading: () => import(${q(route.loadingFile)}),`);
      if (isInitial) {
        lines.push(`    initialLoadingModule,`);
      }
    }
    if (isInitial) {
      lines.push(`    initialModule: initialPageModule,`);
    }
    lines.push(`  },`);
    routeLiterals.push(lines.join('\n'));
  }

  const notFoundComponent =
    options.notFoundRoute !== null
      ? `typeof notFoundModule.default === 'function' ? notFoundModule.default : null`
      : boundaryNotFound !== null
        ? `typeof boundaryNotFoundModule.default === 'function' ? boundaryNotFoundModule.default : null`
        : 'null';

  return `// Generated by Jango. Do not edit.
${imports.join('\n')}

const routes = [
${routeLiterals.join('\n')}
];

const notFoundComponent = ${notFoundComponent};

const rawState = globalThis.${'__JANGO_DATA__'};
const state = rawState !== undefined
  ? decodePayload(rawState)
  : {
      path: location.pathname,
      params: {},
      query: Object.fromEntries(new URLSearchParams(location.search)),
      status: 200,
      data: { page: undefined, layouts: [] },
      actionData: null,
      metadata: null,
    };

const router = createRouter({
  routes,
  app: ${options.appFile !== null ? 'App' : 'null'},
  initial: {
    path: state.path,
    params: state.params ?? {},
    query: state.query ?? {},
    status: state.status ?? 200,
    data: state.data ?? { page: undefined, layouts: [] },
    actionData: state.actionData ?? null,
    metadata: state.metadata ?? null,
  },
  notFoundComponent,
  staleTime: ${JSON.stringify(options.staleTime ?? 30000)},
  appName: ${JSON.stringify(options.appName)},
  appDescription: ${JSON.stringify(options.appDescription)},
});

const root = document.getElementById('jango-app');
if (root !== null) {
  hydrate(createElement(RouterRoot, { router }), root);
}

export { router };
`;
}

// ---------------------------------------------------------------------------
// Server entry (production and dev)
// ---------------------------------------------------------------------------

export type ServerEntryKind = 'production' | 'development' | 'serverless';

export function generateServerEntry(
  notFoundRouteInput: PageRouteInfo | null,
  options: EntryOptions,
  kind: ServerEntryKind,
): string {
  const apiRoutes = options.apiRoutes ?? [];
  const allPages = [
    ...options.routes,
    ...(notFoundRouteInput !== null ? [notFoundRouteInput] : []),
  ];
  const boundaryNotFoundFile =
    notFoundRouteInput === null ? (options.notFoundComponentFile ?? null) : null;
  const moduleFiles = uniqueFiles([
    ...allPages.flatMap(routeModules),
    ...apiRoutes.map((route) => route.file),
    ...(boundaryNotFoundFile !== null ? [boundaryNotFoundFile] : []),
  ]).sort();
  const moduleBindings = createBindings(moduleFiles, 'mod');

  const imports: string[] = [];
  if (kind === 'production') {
    imports.push(`import path from 'node:path';`);
    imports.push(`import { fileURLToPath } from 'node:url';`);
  }
  imports.push(
    `import { createRequestHandler${kind === 'production' ? ', createServer' : ''} } from 'jango-web/server';`,
  );
  if (options.appFile !== null) {
    imports.push(`import App from ${q(options.appFile)};`);
  }
  for (const file of moduleFiles) {
    imports.push(`import * as ${moduleBindings.get(file)} from ${q(file)};`);
  }
  for (const [index, action] of options.actions.entries()) {
    imports.push(`import * as actionModule${index} from ${q(action.file)};`);
  }
  if (options.middlewareFile !== null) {
    imports.push(`import * as middlewareModule from ${q(options.middlewareFile)};`);
  }

  const recordFor = (route: PageRouteInfo): string => {
    const literal = [
      `  {`,
      `    kind: 'page',`,
      `    path: ${JSON.stringify(route.path)},`,
      `    segments: ${JSON.stringify(route.segments)},`,
      `    file: ${JSON.stringify(route.file)},`,
      `    layouts: ${JSON.stringify(route.layouts)},`,
      `    errorFile: ${JSON.stringify(route.errorFile)},`,
      `    loadingFile: ${JSON.stringify(route.loadingFile)},`,
      `    notFoundFile: ${JSON.stringify(route.notFoundFile)},`,
      `    group: ${JSON.stringify(route.group)},`,
      `    load: async () => ${moduleBindings.get(route.file)},`,
      `    layoutModules: [${route.layouts
        .map(
          (file) =>
            `{ file: ${JSON.stringify(file)}, load: async () => ${moduleBindings.get(file)} }`,
        )
        .join(', ')}],`,
      route.errorFile !== null
        ? `    errorModule: { file: ${JSON.stringify(route.errorFile)}, load: async () => ${moduleBindings.get(route.errorFile)} },`
        : `    errorModule: null,`,
      route.loadingFile !== null
        ? `    loadingModule: { file: ${JSON.stringify(route.loadingFile)}, load: async () => ${moduleBindings.get(route.loadingFile)} },`
        : `    loadingModule: null,`,
      route.notFoundFile !== null
        ? `    notFoundModule: { file: ${JSON.stringify(route.notFoundFile)}, load: async () => ${moduleBindings.get(route.notFoundFile)} },`
        : `    notFoundModule: null,`,
      `  }`,
    ];
    return literal.join('\n');
  };

  const routeLiterals = [
    ...options.routes.map((route) => `${recordFor(route)},`),
    ...apiRoutes.map(
      (route) => `  {
    kind: 'api',
    path: ${JSON.stringify(route.path)},
    segments: ${JSON.stringify(route.segments)},
    file: ${JSON.stringify(route.file)},
    load: async () => ${moduleBindings.get(route.file)},
  },`,
    ),
  ];
  const notFoundLiteral = notFoundRouteInput !== null ? recordFor(notFoundRouteInput) : 'null';

  const actionEntries: string[] = [];
  for (const [index, action] of options.actions.entries()) {
    for (const exported of action.exports) {
      actionEntries.push(
        `  ${JSON.stringify(exported.id)}: { exportName: ${JSON.stringify(exported.name)}, load: async () => actionModule${index} },`,
      );
    }
  }

  const assets = JSON.stringify({ pages: options.pageAssets });
  const mode = kind === 'development' ? 'development' : 'production';
  const servesStatic = kind === 'production';

  return `// Generated by Jango. Do not edit.
${imports.join('\n')}

const routes = [
${routeLiterals.join('\n')}
];

const notFoundRoute = ${notFoundLiteral};

const actions = {
${actionEntries.join('\n')}
};

${options.middlewareFile !== null ? `const middleware = typeof middlewareModule.default === 'function' ? [middlewareModule.default] : Array.isArray(middlewareModule.middleware) ? middlewareModule.middleware : [];` : 'const middleware = [];'}

const handler = createRequestHandler({
  app: ${options.appFile !== null ? 'App' : 'null'},
  routes,
  notFoundRoute,
  notFoundComponent: ${
    boundaryNotFoundFile !== null
      ? `{ file: ${JSON.stringify(boundaryNotFoundFile)}, load: async () => ${moduleBindings.get(boundaryNotFoundFile)} }`
      : 'null'
  },
  assets: ${assets},
  actions,
  middleware,
  mode: ${JSON.stringify(mode)},
  appName: ${JSON.stringify(options.appName)},
  appDescription: ${JSON.stringify(options.appDescription)},
  staticDir: ${
    servesStatic
      ? `path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'client')`
      : 'null'
  },
  devScriptUrl: ${kind === 'development' ? `'/__jango/dev-client.js'` : 'null'},
  csp: ${options.csp === true ? 'true' : 'false'},
  allowNoOrigin: ${options.allowNoOrigin === true ? 'true' : 'false'},
  streaming: ${options.streaming === true ? 'true' : 'false'},
  maxBodyBytes: ${JSON.stringify(options.maxBodyBytes ?? 1024 * 1024)},
});

export { handler, routes, actions, notFoundRoute };
${
  kind === 'production'
    ? `
const port = Number.parseInt(process.env.JANGO_PORT ?? process.env.PORT ?? '3000', 10);
const host = process.env.JANGO_HOST ?? process.env.HOST ?? 'localhost';

const server = createServer({
  port,
  host,
  handler,
  trustProxy: ${options.trustProxy === true ? 'true' : 'false'},
  maxBodyBytes: ${JSON.stringify(options.maxBodyBytes ?? 1024 * 1024)},
});
const info = await server.listen();
console.log(\`[jango] production server ready on \${info.url} (port \${info.port})\`);

let shuttingDown = false;
const shutdown = (signal) => {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  console.log(\`[jango] \${signal} received, shutting down\`);
  void server.close({ timeout: 10000 }).then(() => process.exit(0));
};
process.once('SIGTERM', () => shutdown('SIGTERM'));
process.once('SIGINT', () => shutdown('SIGINT'));
`
    : ''
}
`;
}
