/**
 * Vercel adapter: emits the Build Output API v3 layout.
 *
 *   .vercel/output/
 *     config.json                  routing + cache headers
 *     static/                      client chunks, assets and public files
 *     functions/index.func/
 *       index.mjs                  Node serverless entry
 *       .vc-config.json            Node.js launcher configuration
 *
 * Routing: static files are served by the CDN first (`handle: filesystem`);
 * every other request (pages, dynamic routes, API routes, actions, data
 * requests) reaches the single SSR function, which runs the same Jango
 * request handler as the Node server.
 *
 * Vercel only reads this directory after the project's build command, so the
 * plain `jango build` runs this adapter whenever `VERCEL=1` is set (see
 * `detectBuildTarget`). A `vercel.json` is not required.
 */
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { bundleServerless, writeJson } from './bundle';
import { copyDirectory, listFiles, projectPath, removeDirectory } from './fs-utils';
import type { DeployArtifact, DeployContext, DeploymentAdapter, DeployResult } from './types';

const VERCEL_RUNTIME = 'nodejs22.x';

/** Report settings in `vercel.json` that make Vercel ignore the Build Output API. */
async function checkProjectVercelJson(root: string, warnings: string[]): Promise<void> {
  let raw: string;
  try {
    raw = await readFile(path.join(root, 'vercel.json'), 'utf8');
  } catch {
    return;
  }
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(raw) as Record<string, unknown>;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`[jango] vercel.json is not valid JSON: ${message}`);
  }
  if (parsed.builds !== undefined) {
    warnings.push(
      'vercel.json declares "builds". Vercel does not combine it with the Build Output API; remove "builds" and let Jango write .vercel/output/config.json.',
    );
  }
  if (typeof parsed.framework === 'string') {
    warnings.push(
      `vercel.json sets framework "${parsed.framework}". Vercel then uses that framework's builder instead of .vercel/output; use "framework": null or remove the key.`,
    );
  }
  if (typeof parsed.outputDirectory === 'string') {
    warnings.push(
      `vercel.json sets outputDirectory "${parsed.outputDirectory}". Vercel ignores it when .vercel/output exists, so the setting only causes confusion.`,
    );
  }
}

/** Fail loudly when an artifact Vercel needs was not written. */
async function assertArtifact(root: string, file: string): Promise<void> {
  const info = await stat(file).catch(() => null);
  if (info === null || !info.isFile() || info.size === 0) {
    throw new Error(
      `[jango] Vercel output is incomplete: ${projectPath(root, file)} is missing or empty. Re-run "jango build --target vercel".`,
    );
  }
}

export const vercelAdapter: DeploymentAdapter = {
  target: 'vercel',
  label: 'Vercel',
  description: 'Vercel Functions with the Build Output API v3 (SSR + static assets).',
  async emit(context: DeployContext): Promise<DeployResult> {
    const { config, report } = context;
    const root = config.root;
    const outRoot = path.join(root, '.vercel', 'output');
    const staticDir = path.join(outRoot, 'static');
    const functionDir = path.join(outRoot, 'functions', 'index.func');

    const warnings: string[] = [];
    await checkProjectVercelJson(root, warnings);

    // Only the generated output is replaced; .vercel/project.json (the CLI link) is kept.
    await removeDirectory(outRoot);
    await copyDirectory(report.clientDir, staticDir);

    const entry = `import { handler } from ${JSON.stringify(report.handlerFile)};
import { toNodeHandler } from 'jango-web/server';

// Vercel's Node.js launcher passes the raw Node request/response objects.
export default toNodeHandler(handler, { trustProxy: true });
`;
    const functionFile = path.join(functionDir, 'index.mjs');
    const functionBytes = await bundleServerless({
      root,
      entrySource: entry,
      outfile: functionFile,
      platform: 'node',
      minify: config.build.minify,
      sourcemap: config.build.sourcemap,
    });

    const vcConfigBytes = await writeJson(path.join(functionDir, '.vc-config.json'), {
      runtime: VERCEL_RUNTIME,
      handler: 'index.mjs',
      launcherType: 'Nodejs',
      supportsResponseStreaming: true,
      maxDuration: 30,
    });

    const configBytes = await writeJson(path.join(outRoot, 'config.json'), {
      version: 3,
      routes: [
        {
          src: '/chunks/(.*)',
          headers: { 'cache-control': 'public, max-age=31536000, immutable' },
        },
        {
          src: '/assets/(.*)',
          headers: { 'cache-control': 'public, max-age=31536000, immutable' },
        },
        { handle: 'filesystem' },
        { src: '/(.*)', dest: '/index' },
      ],
    });

    for (const file of [
      path.join(outRoot, 'config.json'),
      path.join(functionDir, '.vc-config.json'),
      functionFile,
      path.join(staticDir, 'manifest.json'),
    ]) {
      await assertArtifact(root, file);
    }

    const staticFiles = await listFiles(staticDir);
    const artifacts: DeployArtifact[] = [
      {
        path: projectPath(root, path.join(outRoot, 'config.json')),
        kind: 'config',
        bytes: configBytes,
      },
      {
        path: projectPath(root, path.join(functionDir, '.vc-config.json')),
        kind: 'config',
        bytes: vcConfigBytes,
      },
      { path: projectPath(root, functionFile), kind: 'function', bytes: functionBytes },
      ...staticFiles.map((file) => ({
        path: projectPath(root, path.join(staticDir, file)),
        kind: 'static' as const,
        bytes: 0,
      })),
    ];

    return {
      target: 'vercel',
      outputDir: '.vercel/output',
      artifacts,
      notes: [
        'Deploy with: vercel deploy --prebuilt (or npx vercel deploy --prebuilt).',
        'Vercel Git deployments read .vercel/output automatically; no framework preset or output directory is needed.',
        'Static assets are served from .vercel/output/static; everything else runs in one Node function.',
        'Environment variables set in the Vercel project are available at runtime via process.env.',
      ],
      warnings,
      deployCommand: 'vercel deploy --prebuilt',
      serverRendered: true,
    };
  },
};
