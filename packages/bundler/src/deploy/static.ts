/**
 * Static hosting adapter.
 *
 * Prerenders every page route without dynamic parameters through the real
 * production request handler, so the emitted HTML is byte-for-byte what SSR
 * would return (same assets, same inline state, same hydration boot). Routes
 * that need request data are reported as unsupported instead of silently
 * producing a broken page.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { importHandler } from './bundle';
import { copyDirectory, projectPath, removeDirectory } from './fs-utils';
import type { DeployArtifact, DeployContext, DeploymentAdapter, DeployResult } from './types';

/** `/` -> index.html, `/about` -> about/index.html. */
export function pageOutputPath(routePath: string): string {
  const clean = routePath.replace(/^\/+|\/+$/g, '');
  return clean === '' ? 'index.html' : `${clean}/index.html`;
}

const NOT_FOUND_PROBE = '/__jango_static_not_found__';

export const staticAdapter: DeploymentAdapter = {
  target: 'static',
  label: 'Static hosting',
  description: 'Prerendered HTML for static hosts (no SSR, no API routes, no actions).',
  async emit(context: DeployContext): Promise<DeployResult> {
    const { config, report } = context;
    const root = config.root;
    const outDir = path.join(root, 'dist', 'deploy', 'static');
    await removeDirectory(outDir);
    const copied = await copyDirectory(report.clientDir, outDir);

    const handler = await importHandler(report.handlerFile);
    const artifacts: DeployArtifact[] = copied.map((file) => ({
      path: projectPath(root, path.join(outDir, file.relative)),
      kind: 'static' as const,
      bytes: file.bytes,
    }));
    const warnings: string[] = [];

    const staticPages = report.routes.filter((route) => route.kind === 'page' && !route.dynamic);
    const dynamicPages = report.routes.filter((route) => route.kind === 'page' && route.dynamic);
    for (const route of dynamicPages) {
      warnings.push(
        `Skipped dynamic route ${route.path}: static hosting cannot prerender parameterised pages.`,
      );
    }
    if (report.routes.some((route) => route.kind === 'api')) {
      warnings.push(
        'API routes and server actions are not available on static hosting; they are omitted from the output.',
      );
    }

    for (const route of staticPages) {
      const response = await handler(new Request(`http://localhost${route.path}`));
      const body = await response.text();
      if (response.status >= 400) {
        warnings.push(
          `Skipped ${route.path}: the page returned HTTP ${response.status} during prerender.`,
        );
        continue;
      }
      const relative = pageOutputPath(route.path);
      const target = path.join(outDir, relative);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, body, 'utf8');
      artifacts.push({
        path: projectPath(root, target),
        kind: 'html',
        bytes: Buffer.byteLength(body),
      });
    }

    const notFoundResponse = await handler(new Request(`http://localhost${NOT_FOUND_PROBE}`));
    if (notFoundResponse.status === 404) {
      const body = await notFoundResponse.text();
      const target = path.join(outDir, '404.html');
      await writeFile(target, body, 'utf8');
      artifacts.push({
        path: projectPath(root, target),
        kind: 'html',
        bytes: Buffer.byteLength(body),
      });
    }

    return {
      target: 'static',
      outputDir: 'dist/deploy/static',
      artifacts,
      notes: [
        'Upload dist/deploy/static to any static host (S3, GitHub Pages, nginx, a CDN).',
        'Serve /about as /about/index.html (directory index); 404.html is generated for not-found responses.',
        'Pages that read request data or use server actions are not supported on static hosting.',
        'Absolute asset paths assume the site is served from the domain root.',
      ],
      warnings,
      deployCommand: null,
      serverRendered: false,
    };
  },
};
