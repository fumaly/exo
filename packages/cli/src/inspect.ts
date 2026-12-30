/** `jango inspect`: print the resolved project configuration and routes. */
import { discoverActionModules, loadProjectConfig } from '@fumaly/jango-bundler';
import { discoverRoutes } from '@fumaly/jango-router/node';

export interface InspectOptions {
  json: boolean;
}

export async function runInspect(options: InspectOptions): Promise<void> {
  const root = process.cwd();
  const { config, file } = await loadProjectConfig(root, 'production', {});
  const { routes, notFoundRoute, notFoundComponentFile } = discoverRoutes({
    pagesDir: config.pagesDir,
    notFoundFile: config.notFoundFile,
  });
  const actions = discoverActionModules({ root, srcDir: config.srcDir });

  const report = {
    root,
    configFile: file,
    config: {
      mode: config.mode,
      app: config.app,
      server: config.server,
      build: config.build,
      data: config.data,
      security: config.security,
      plugins: config.plugins.map((plugin) => plugin.name),
    },
    routes: routes.map((route) => ({
      kind: route.kind,
      path: route.path,
      file: relative(root, route.file),
      layouts: route.kind === 'page' ? route.layouts.map((layout) => relative(root, layout)) : [],
    })),
    notFound: notFoundRoute !== null ? relative(root, notFoundRoute.file) : notFoundComponentFile,
    actions: actions.flatMap((module) =>
      module.exports.map((exported) => ({
        name: exported.name,
        id: exported.id,
        file: module.relativeFile,
      })),
    ),
  };

  if (options.json) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  console.log(`\n  jango.js project: ${root}`);
  console.log(`  Config: ${file ?? '(defaults, no jango.config.ts)'}`);
  console.log(`  App: ${config.app.name}`);
  console.log(`  Server: http://${config.server.host}:${config.server.port}`);
  console.log(
    `  Output: ${config.build.outDir} (${config.build.minify ? 'minified' : 'unminified'})`,
  );
  console.log(`  Plugins: ${report.config.plugins.join(', ') || '(none)'}`);
  console.log(`  Routes: ${routes.length}`);
  for (const route of report.routes) {
    console.log(`    ${route.kind.padEnd(4)} ${route.path.padEnd(22)} ${route.file}`);
    for (const layout of route.layouts) {
      console.log(`         layout: ${layout}`);
    }
  }
  console.log(`  Actions: ${report.actions.length}`);
  for (const action of report.actions) {
    console.log(`    ${action.id.padEnd(28)} ${action.file}#${action.name}`);
  }
  console.log('');
}

function relative(root: string, file: string): string {
  return file.startsWith(root) ? file.slice(root.length + 1) : file;
}
