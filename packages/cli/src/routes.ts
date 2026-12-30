/** `jango routes`: list discovered routes for the current project. */
import { loadProjectConfig } from '@fumaly/jango-bundler';
import { discoverRoutes } from '@fumaly/jango-router/node';

export async function runRoutes(): Promise<void> {
  const root = process.cwd();
  const { config } = await loadProjectConfig(root, 'development', {});
  const { routes, notFoundRoute } = discoverRoutes({
    pagesDir: config.pagesDir,
    notFoundFile: config.notFoundFile,
  });

  if (routes.length === 0 && notFoundRoute === null) {
    console.log('No routes found. Add pages under src/pages/.');
    return;
  }

  const rows: Array<{ type: string; route: string; file: string }> = routes.map((route) => ({
    type: route.kind === 'api' ? 'api' : 'page',
    route: route.path,
    file: relative(root, route.file),
  }));
  if (notFoundRoute !== null) {
    rows.push({ type: 'page', route: '404', file: relative(root, notFoundRoute.file) });
  }

  const typeWidth = Math.max(...rows.map((row) => row.type.length));
  const routeWidth = Math.max(...rows.map((row) => row.route.length), 5);
  const fileWidth = Math.max(...rows.map((row) => row.file.length));

  console.log(`\n  ${'Type'.padEnd(typeWidth)}  ${'Route'.padEnd(routeWidth)}  File`);
  console.log(`  ${'-'.repeat(typeWidth)}  ${'-'.repeat(routeWidth)}  ${'-'.repeat(fileWidth)}`);
  for (const row of rows) {
    console.log(`  ${row.type.padEnd(typeWidth)}  ${row.route.padEnd(routeWidth)}  ${row.file}`);
  }
  console.log(`\n  ${rows.length} route(s)\n`);
}

function relative(from: string, to: string): string {
  return to.startsWith(from) ? to.slice(from.length + 1) : to;
}
