/**
 * Deployment adapter registry. `jango build --target <name>` and
 * `jango deploy` both go through this module, so every platform reuses the
 * same production build and the same serverless bundling path.
 */
import { DEPLOY_TARGETS, type DeployTarget, type ResolvedConfig } from '@fumaly/jango-shared';
import type { BuildReport } from '../build';
import { cloudflarePagesAdapter, cloudflareWorkersAdapter } from './cloudflare';
import { netlifyAdapter } from './netlify';
import { nodeAdapter } from './node';
import { staticAdapter } from './static';
import type { DeploymentAdapter, DeployResult } from './types';
import { vercelAdapter } from './vercel';

export { pagesRoutes } from './cloudflare';
export { pageOutputPath } from './static';
export type { DeployArtifact, DeployContext, DeploymentAdapter, DeployResult } from './types';

const ADAPTERS: Record<DeployTarget, DeploymentAdapter> = {
  node: nodeAdapter,
  static: staticAdapter,
  vercel: vercelAdapter,
  netlify: netlifyAdapter,
  'cloudflare-workers': cloudflareWorkersAdapter,
  'cloudflare-pages': cloudflarePagesAdapter,
};

export function getAdapter(target: DeployTarget): DeploymentAdapter {
  const adapter = ADAPTERS[target];
  if (adapter === undefined) {
    throw new Error(
      `[jango] Unknown deploy target "${target}". Available targets: ${DEPLOY_TARGETS.join(', ')}.`,
    );
  }
  return adapter;
}

export function listAdapters(): DeploymentAdapter[] {
  return DEPLOY_TARGETS.map((target) => ADAPTERS[target]);
}

/** Run the adapter for a completed build. */
export async function deployProject(
  config: ResolvedConfig,
  report: BuildReport,
  target: DeployTarget,
  log: (message: string) => void = () => undefined,
): Promise<DeployResult> {
  return getAdapter(target).emit({ config, report, log });
}

export interface DetectedPlatform {
  target: DeployTarget;
  reason: string;
}

/**
 * Platform detection for the plain `jango build` command.
 *
 * Vercel runs the project's build script with no arguments and then reads
 * `.vercel/output`; a deployment cannot pass `--target`. Without this, the
 * build writes `dist/` only and Vercel falls back to the `public/` directory
 * (the "Other" preset default), which has no `index.html` and answers every
 * request with `404: NOT_FOUND`.
 *
 * Other providers are configured through files their adapter would rewrite
 * (`netlify.toml`, `wrangler.toml`) or a dashboard setting, so their adapters
 * stay explicit and are never run implicitly by `jango build`.
 */
export function detectBuildTarget(env: NodeJS.ProcessEnv = process.env): DetectedPlatform | null {
  if (env.VERCEL === '1') {
    return { target: 'vercel', reason: 'VERCEL=1' };
  }
  return null;
}

/**
 * Detect the hosting platform from environment variables so `jango deploy`
 * works in CI without configuration. Returns null when nothing matches.
 */
export function detectPlatform(env: NodeJS.ProcessEnv = process.env): DetectedPlatform | null {
  const buildTarget = detectBuildTarget(env);
  if (buildTarget !== null) {
    return buildTarget;
  }
  if (env.NETLIFY === 'true') {
    return { target: 'netlify', reason: 'NETLIFY=true' };
  }
  if (env.CF_PAGES === '1') {
    return { target: 'cloudflare-pages', reason: 'CF_PAGES=1' };
  }
  if (env.CLOUDFLARE_WORKERS === '1' || env.WORKERS_CI === '1') {
    return { target: 'cloudflare-workers', reason: 'CLOUDFLARE_WORKERS/WORKERS_CI' };
  }
  return null;
}
